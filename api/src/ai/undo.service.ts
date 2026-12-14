import { HttpException, Inject, Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service';
import { AttachmentsService } from '../attachments/attachments.service';
import { AuditService } from '../audit/audit.service';
import type { Me } from '../auth/auth.service';
import type { z } from 'zod';
import { DbService, type Queryable } from '../db/db.service';
import { ChangesService } from '../realtime/changes.service';
import { logLine } from '../observability/log';
import { MetricsService } from '../observability/metrics.service';
import { TicketsService, type Caller } from '../tickets/tickets.service';
import type { Applied } from './apply.service';
import type { Who } from './previews.service';
import { AiSettingsService } from './settings.service';
import { AiSupportService } from './ai-support.service';
import { changedSince, storedAfter, storedBefore, storedCreated, undoRefusalFor, UndoConflict, UNDO_HOURS, type Expected, type UndoInput } from './undo';

export interface Kept { id: string; expiresAt: Date }
export interface UndoResult { undoId: string; restored: { id: number; key: string; version: number }[]; removed: { id: number; key: string }[] }

interface Claimed { id: string; previewId: string; before: z.infer<typeof storedBefore>; created: z.infer<typeof storedCreated>; after: z.infer<typeof storedAfter> }
interface Done { result: UndoResult; paths: string[]; spaceIds: number[] }

/** Single use: the same statement that finds the undo marks it used, so two at once, here or on another copy of the API, apply it once. A rollback releases it. */
const CLAIM = `UPDATE ai_undo SET undone_at = now() WHERE id = $1 AND org_id = $2 AND user_id = $3 AND undone_at IS NULL AND expires_at > now()
  RETURNING id, preview_id, before, created, after_versions`;
/** A new ticket someone has since given a file or a child (neither changes its version) is not Viva's to remove any more. */
const GROWN = `SELECT t.id FROM tickets t WHERE t.org_id = $1 AND t.id = ANY($2::bigint[]) AND (
    EXISTS (SELECT 1 FROM attachments a WHERE a.org_id = t.org_id AND a.ticket_id = t.id)
    OR EXISTS (SELECT 1 FROM tickets c WHERE c.org_id = t.org_id AND (c.parent_id = t.id OR c.epic_id = t.id) AND c.id <> ALL($2::bigint[])))`;

/** What a person confirmed, kept for a day so they can take it back: the tickets as they were, the ones made, and the version each was left at. */
@Injectable()
export class AiUndoService {
  private readonly db: DbService;
  private readonly access: AccessService;
  private readonly audit: AuditService;
  private readonly metrics: MetricsService;
  private readonly tickets: TicketsService;
  private readonly files: AttachmentsService;
  private readonly changes: ChangesService;
  private readonly settings: AiSettingsService;
  private readonly support: AiSupportService;

  constructor(@Inject(DbService) db: DbService, @Inject(AccessService) access: AccessService, @Inject(AuditService) audit: AuditService, @Inject(MetricsService) metrics: MetricsService, @Inject(TicketsService) tickets: TicketsService,
    @Inject(AttachmentsService) files: AttachmentsService, @Inject(ChangesService) changes: ChangesService, @Inject(AiSettingsService) settings: AiSettingsService, @Inject(AiSupportService) support: AiSupportService) {
    this.db = db;
    this.access = access;
    this.audit = audit;
    this.metrics = metrics;
    this.tickets = tickets;
    this.files = files;
    this.changes = changes;
    this.settings = settings;
    this.support = support;
  }

  /** Stores the undo of a preview just applied, in the transaction that applied it, so a stored undo always matches changes that really happened. */
  async keep(tx: Queryable, { me, orgId }: Who, previewId: string, applied: Applied): Promise<Kept> {
    const made = await tx.query<{ id: string; version: number }>('SELECT id, version FROM tickets WHERE org_id = $1 AND id = ANY($2::bigint[])', [orgId, applied.created.map(c => c.id)]);
    const after = Object.fromEntries([...applied.updated.map(u => [String(u.id), u.version]), ...made.rows.map(r => [r.id, r.version])]);
    const row = await tx.query<{ id: string; expires_at: Date }>(
      `INSERT INTO ai_undo (org_id, user_id, preview_id, before, created, after_versions, expires_at)
       VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, now() + make_interval(hours => $7::int)) RETURNING id, expires_at`,
      [orgId, me.user.id, previewId, JSON.stringify(applied.before), JSON.stringify(applied.created), JSON.stringify(after), UNDO_HOURS]);
    return { id: row.rows[0].id, expiresAt: row.rows[0].expires_at };
  }

  /** Puts back what a confirmed preview changed, all of it or none: edited tickets as they were, created tickets removed. Refused when any of them changed since. */
  async undo(me: Me, orgId: string, input: UndoInput, ip: string): Promise<UndoResult> {
    const who = { me, orgId, ip };
    this.access.role(me, orgId);
    await this.support.requireUnderConfirmLimit(me, orgId, ip);
    const settings = await this.settings.get(orgId);
    // Not writesEnabled: undo is the way back, so it stays open when writes are turned off; it still needs Viva on and runs as this person.
    this.support.requireOn(settings);
    const held: { claimed?: Claimed } = {};
    let done: Done | undefined;
    try {
      done = await this.db.transaction(tx => this.run(tx, who, input.undoId, held));
    } catch (e) {
      await this.failed(who, input.undoId, held.claimed, e);
      throw e;
    }
    if (!done) throw await this.refuse(who, input.undoId);
    // Committed: whatever fails from here (file clean-up, telling open pages) is logged, never an error that hides the result.
    await this.afterCommit(orgId, done).catch((e: unknown) => logLine('warn', 'ai.undo after-commit work failed', { orgId, undoId: input.undoId, reason: e instanceof Error ? e.name : 'unknown' }));
    return done.result;
  }

  private async afterCommit(orgId: string, done: Done): Promise<void> {
    this.metrics.inc('ai_undo_total', { outcome: 'ok' });
    this.metrics.inc('ticket_writes_total', { action: 'update' }, done.result.restored.length);
    this.metrics.inc('ticket_writes_total', { action: 'delete' }, done.result.removed.length);
    await this.changes.publishMany(done.spaceIds.map(spaceId => ({ orgId, change: { kind: 'ticket', spaceId } })));
    await this.files.removeFiles(done.paths);
  }

  private async run(tx: Queryable, who: Who, undoId: string, held: { claimed?: Claimed }): Promise<Done | undefined> {
    const claimed = await this.claim(tx, who, undoId);
    if (!claimed) return undefined;
    held.claimed = claimed;
    const spaceIds = [...new Set([...claimed.before.map(b => b.spaceId), ...claimed.created.map(c => c.spaceId)])];
    const levels = await Promise.all(spaceIds.map(id => this.access.require(who.me, who.orgId, 'space', id, 'edit')));
    const levelOf = new Map(spaceIds.map((id, i) => [id, levels[i]]));
    const expected: Expected[] = [...claimed.before, ...claimed.created].map(t => ({ id: t.id, key: t.key, version: claimed.after[String(t.id)] ?? -1 }));
    await this.requireUnchanged(tx, who.orgId, expected, claimed.created.map(c => c.id));
    const via = { source: 'viva', previewId: claimed.previewId, undo: true } as const;
    const caller = (spaceId: number): Caller => ({ actor: who.me.user.id, name: who.me.user.name, ip: who.ip, level: levelOf.get(spaceId) ?? 'none', via });
    for (const b of claimed.before) await this.tickets.restore(tx, who.orgId, b, claimed.after[String(b.id)] ?? -1, caller(b.spaceId));
    const paths: string[] = [];
    for (const c of claimed.created) paths.push(...(await this.tickets.drop(tx, who.orgId, c.id, claimed.after[String(c.id)] ?? -1, caller(c.spaceId))).paths);
    const result: UndoResult = { undoId, restored: claimed.before.map(b => ({ id: b.id, key: b.key, version: (claimed.after[String(b.id)] ?? 0) + 1 })), removed: claimed.created.map(({ id, key }) => ({ id, key })) };
    await this.audit.record({ actor: who.me.user.id, orgId: who.orgId, action: 'ai.undo', outcome: 'ok', sourceIp: who.ip, detail: { undoId, previewId: claimed.previewId, restored: result.restored.length, removed: result.removed.length } }, tx);
    return { result, paths, spaceIds };
  }

  private async claim(tx: Queryable, { me, orgId }: Who, undoId: string): Promise<Claimed | undefined> {
    const row = (await tx.query<{ id: string; preview_id: string; before: unknown; created: unknown; after_versions: unknown }>(CLAIM, [undoId, orgId, me.user.id])).rows[0];
    if (!row) return undefined;
    const before = storedBefore.safeParse(row.before);
    const created = storedCreated.safeParse(row.created);
    const after = storedAfter.safeParse(row.after_versions);
    if (!before.success || !created.success || !after.success) throw new HttpException({ code: 'ai_undo_invalid', message: 'This change cannot be undone.' }, 422);
    return { id: row.id, previewId: row.preview_id, before: before.data, created: created.data, after: after.data };
  }

  /** Locks every ticket involved, so nobody edits one between this check and the restore, and refuses when any is not as Viva left it. */
  private async requireUnchanged(tx: Queryable, orgId: string, expected: Expected[], createdIds: number[]): Promise<void> {
    const now = await tx.query<{ id: string; version: number }>('SELECT id, version FROM tickets WHERE org_id = $1 AND id = ANY($2::bigint[]) ORDER BY id FOR UPDATE', [orgId, expected.map(e => e.id)]);
    const grown = new Set((await tx.query<{ id: string }>(GROWN, [orgId, createdIds])).rows.map(r => Number(r.id)));
    const changed = changedSince(expected, new Map(now.rows.map(r => [Number(r.id), r.version])));
    const extra = expected.filter(e => grown.has(e.id)).map(e => e.key);
    const keys = [...new Set([...changed, ...extra])];
    if (keys.length > 0) throw new UndoConflict(keys);
  }

  /** The answer for an undo that cannot be claimed: not theirs or unknown, already used, or past its day. */
  private async refuse(who: Who, undoId: string): Promise<HttpException> {
    const row = (await this.db.query<{ undone: boolean }>('SELECT undone_at IS NOT NULL AS undone FROM ai_undo WHERE id = $1 AND org_id = $2 AND user_id = $3', [undoId, who.orgId, who.me.user.id])).rows[0];
    const refusal = undoRefusalFor(row);
    if (refusal.outcome !== 'unknown') {
      this.metrics.inc('ai_undo_total', { outcome: refusal.outcome });
      await this.record(who, 'denied', { undoId, reason: refusal.outcome });
    }
    return new HttpException({ code: refusal.code, message: refusal.message }, refusal.http);
  }

  /** The undo was rolled back (so it can be tried again): a changed ticket or a refused permission is counted and audited, with keys and no text. */
  private async failed(who: Who, undoId: string, claimed: Claimed | undefined, error: unknown): Promise<void> {
    if (!claimed || !(error instanceof HttpException)) return;
    const conflict = error instanceof UndoConflict;
    this.metrics.inc('ai_undo_total', { outcome: conflict ? 'conflict' : 'denied' });
    await this.record(who, 'denied', { undoId, previewId: claimed.previewId, reason: conflict ? 'conflict' : 'denied', ...(conflict ? { tickets: error.tickets.join(',') } : {}) });
  }

  private record(who: Who, outcome: 'denied', detail: Record<string, string>): Promise<void> {
    return this.audit.record({ actor: who.me.user.id, orgId: who.orgId, action: 'ai.undo', outcome, sourceIp: who.ip, detail });
  }
}
