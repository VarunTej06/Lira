import { HttpException, Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import type { Me } from '../auth/auth.service';
import { must } from '../common/must';
import { DbService, type Queryable } from '../db/db.service';
import { MetricsService } from '../observability/metrics.service';
import { proposedChange, type ProposedChange } from './actions';
import { editedKeys, MAX_PENDING_PREVIEWS, PREVIEW_MINUTES, PreviewConflict, refusalFor, type Stored } from './preview';

/** A preview the person has just claimed: exactly what was stored, read back through its schema. */
export interface Claimed { id: string; changes: ProposedChange[]; baseVersions: Record<string, number> }
export interface Who { me: Me; orgId: string; ip: string }

const storedChanges = z.array(proposedChange).min(1).max(20);
const storedVersions = z.record(z.string(), z.number().int());

/** Marks the preview as spent in the same statement that reads it, so a second confirm, here or on another copy of the API, finds nothing to claim. */
const CLAIM = `UPDATE ai_previews SET status = 'applied' WHERE id = $1 AND org_id = $2 AND user_id = $3 AND status = 'pending' AND expires_at > now() RETURNING id, changes, base_versions`;
/** Stored only while the person holds fewer than the allowed number of pending previews. */
const INSERT = `INSERT INTO ai_previews (org_id, user_id, changes, base_versions, expires_at)
  SELECT $1::uuid, $2::uuid, $3::jsonb, $4::jsonb, now() + make_interval(mins => $5::int)
  WHERE (SELECT count(*) FROM ai_previews WHERE org_id = $1 AND user_id = $2 AND status = 'pending' AND expires_at > now()) < $6
  RETURNING id, expires_at`;

/** The pending previews: stored when Viva proposes, claimed exactly once when the person confirms. They hold ticket text for ten minutes and are only ever read by their owner. */
@Injectable()
export class AiPreviewsService {
  private readonly db: DbService;
  private readonly audit: AuditService;
  private readonly metrics: MetricsService;

  constructor(@Inject(DbService) db: DbService, @Inject(AuditService) audit: AuditService, @Inject(MetricsService) metrics: MetricsService) {
    this.db = db;
    this.audit = audit;
    this.metrics = metrics;
  }

  /**
   * Keeps the changes as a pending preview, or says the person already has too many waiting. `seen` holds the version each ticket had when the model was
   * shown it, so an edit made while the model was answering is a conflict at confirm; only the tickets the changes edit are pinned.
   */
  async propose(me: Me, orgId: string, changes: ProposedChange[], seen: ReadonlyMap<string, number>): Promise<Stored | 'too_many'> {
    const versions = Object.fromEntries(editedKeys(changes).map(key => [key, must(seen.get(key))]));
    const made = await this.db.query<{ id: string; expires_at: Date }>(INSERT, [orgId, me.user.id, JSON.stringify(changes), JSON.stringify(versions), PREVIEW_MINUTES, MAX_PENDING_PREVIEWS]);
    if (!made.rows[0]) { this.metrics.inc('ai_previews_total', { outcome: 'too_many' }); return 'too_many'; }
    this.metrics.inc('ai_previews_total', { outcome: 'proposed' });
    return { id: made.rows[0].id, expiresAt: made.rows[0].expires_at };
  }

  /**
   * Claims the preview and runs `work` on it in one transaction, so what the preview says is applied entirely or not at all and the
   * claim is undone with it. A refusal (someone else's, unknown, expired, used) is thrown after the transaction; a failed `work`
   * leaves the preview spent as `conflict` or `cancelled`, so it cannot be tried again, and is audited without any text.
   */
  async consume<T>(who: Who, previewId: string, work: (claimed: Claimed, tx: Queryable) => Promise<T>): Promise<T> {
    const held: { claimed?: Claimed } = {};
    let result: { done: T } | undefined;
    try {
      result = await this.db.transaction(async tx => {
        const claimed = await this.claim(tx, who, previewId);
        if (!claimed) return undefined;
        held.claimed = claimed;
        const done = await work(claimed, tx);
        await this.record(who, { previewId, outcome: 'ok', detail: { changes: claimed.changes.length } }, tx);
        return { done };
      });
    } catch (e) {
      if (held.claimed) await this.fail(who, held.claimed, e);
      throw e;
    }
    if (!result) throw await this.refuse(who, previewId);
    this.metrics.inc('ai_previews_total', { outcome: 'confirmed' });
    return result.done;
  }

  private async claim(tx: Queryable, { orgId, me }: Who, previewId: string): Promise<Claimed | undefined> {
    const row = (await tx.query<{ id: string; changes: unknown; base_versions: unknown }>(CLAIM, [previewId, orgId, me.user.id])).rows[0];
    if (!row) return undefined;
    const changes = storedChanges.safeParse(row.changes);
    const versions = storedVersions.safeParse(row.base_versions);
    if (!changes.success || !versions.success) throw new HttpException({ code: 'ai_preview_invalid', message: 'This proposal cannot be applied.' }, 422);
    return { id: row.id, changes: changes.data, baseVersions: versions.data };
  }

  /** The answer for a preview that cannot be claimed. An unconfirmed one past its time is marked expired here, since nothing else would. */
  private async refuse(who: Who, previewId: string): Promise<HttpException> {
    const own = [previewId, who.orgId, who.me.user.id];
    await this.db.query("UPDATE ai_previews SET status = 'expired' WHERE id = $1 AND org_id = $2 AND user_id = $3 AND status = 'pending' AND expires_at <= now()", own);
    const row = (await this.db.query<{ status: string }>('SELECT status FROM ai_previews WHERE id = $1 AND org_id = $2 AND user_id = $3', own)).rows[0];
    const refusal = refusalFor(row);
    if (refusal.outcome !== 'unknown') {
      await this.record(who, { previewId, outcome: 'denied', detail: { reason: refusal.outcome } });
      if (refusal.outcome === 'expired') this.metrics.inc('ai_previews_total', { outcome: 'expired' });
    }
    return new HttpException({ code: refusal.code, message: refusal.message }, refusal.http);
  }

  /** The apply failed and was rolled back: the preview is spent as `conflict` when tickets changed, else `cancelled`; an error that is not the person's to fix leaves it pending. */
  private async fail(who: Who, claimed: Claimed, error: unknown): Promise<void> {
    const conflict = error instanceof PreviewConflict;
    if (!conflict && !(error instanceof HttpException)) return;
    const status = conflict ? 'conflict' : 'cancelled';
    await this.db.query("UPDATE ai_previews SET status = $4 WHERE id = $1 AND org_id = $2 AND user_id = $3 AND status = 'pending'", [claimed.id, who.orgId, who.me.user.id, status]);
    this.metrics.inc('ai_previews_total', { outcome: conflict ? 'conflict' : 'denied' });
    await this.record(who, { previewId: claimed.id, outcome: 'denied', detail: { changes: claimed.changes.length, reason: status, ...(conflict ? { tickets: error.tickets.join(',') } : {}) } });
  }

  private record(who: Who, e: { previewId: string; outcome: 'ok' | 'denied'; detail: Record<string, string | number> }, tx?: Queryable): Promise<void> {
    return this.audit.record({ actor: who.me.user.id, orgId: who.orgId, action: 'ai.confirm', outcome: e.outcome, sourceIp: who.ip, detail: { previewId: e.previewId, ...e.detail } }, tx);
  }
}
