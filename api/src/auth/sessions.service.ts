import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { DbService, type Queryable } from '../db/db.service';
import { runInScope } from '../db/scope';
import { deviceLabel } from './deviceLabel';

/** One of a person's sessions, as their list shows it. `current` is the one making the request. */
export interface SessionInfo { id: string; current: boolean; device: string; ipHint: string | null; createdAt: string; lastSeenAt: string; remember: boolean }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A person's own sessions: see them, end one, end all but this one. Every query is scoped to the person, so another person's session is never reachable. */
@Injectable()
export class SessionsService {
  private readonly db: DbService;
  private readonly audit: AuditService;

  constructor(@Inject(DbService) db: DbService, @Inject(AuditService) audit: AuditService) {
    this.db = db;
    this.audit = audit;
  }

  /** The person's live sessions, most recently used first. `currentTokenHash` is hashToken() of the cookie that made the request. */
  async list(userId: string, currentTokenHash: string): Promise<SessionInfo[]> {
    const rows = await this.db.query<{ id: string; current: boolean; user_agent: string | null; ip_hint: string | null; created_at: Date; last_seen_at: Date; remember: boolean }>(
      `SELECT id, (token_hash = $2 OR COALESCE(previous_token_hash = $2, false)) AS current, user_agent, ip_hint, created_at, last_seen_at, remember
         FROM sessions WHERE user_id = $1 AND expires_at > now() ORDER BY last_seen_at DESC, created_at DESC`, [userId, currentTokenHash]);
    return rows.rows.map(r => ({ id: r.id, current: r.current, device: deviceLabel(r.user_agent), ipHint: r.ip_hint, createdAt: r.created_at.toISOString(), lastSeenAt: r.last_seen_at.toISOString(), remember: r.remember }));
  }

  /** Ends one of the person's own sessions. Someone else's session, or one that does not exist, is the same "not found", so its existence is never revealed. */
  async revoke(userId: string, sessionId: string, ip: string): Promise<void> {
    if (!UUID.test(sessionId)) throw new NotFoundException('That session was not found.');
    await this.db.transaction(async tx => {
      const gone = await tx.query('DELETE FROM sessions WHERE id = $1 AND user_id = $2', [sessionId, userId]);
      if (gone.rowCount !== 1) throw new NotFoundException('That session was not found.');
      await this.audit.record({ actor: userId, action: 'session.revoke', outcome: 'ok', sourceIp: ip }, tx);
    });
  }

  /** Ends every session of the person except the one whose token hash is given. Returns how many ended. */
  async revokeOthers(userId: string, keepHash: string, ip: string): Promise<number> {
    return this.db.transaction(async tx => {
      const gone = await tx.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2 AND previous_token_hash IS DISTINCT FROM $2', [userId, keepHash]);
      const count = gone.rowCount ?? 0;
      await this.audit.record({ actor: userId, action: 'session.revoke_others', outcome: 'ok', sourceIp: ip, detail: { count } }, tx);
      return count;
    });
  }

  /**
   * After a member was removed from an organisation: when they now belong to none, ends all their sessions. Runs across organisations on
   * purpose (the removal's own scope sees only one), so it is a statement of its own after the removal committed. Returns how many ended.
   */
  async endIfNoMembership(userId: string, actor: string, orgId: string, ip: string): Promise<number> {
    return runInScope('all', () => this.db.transaction(async tx => {
      const gone = await tx.query('DELETE FROM sessions WHERE user_id = $1 AND NOT EXISTS (SELECT 1 FROM memberships WHERE user_id = $1)', [userId]);
      const count = gone.rowCount ?? 0;
      if (count > 0) await this.audit.record({ actor, orgId, action: 'session.revoke_all', outcome: 'ok', sourceIp: ip, detail: { userId, count, reason: 'removed_from_last_organisation' } }, tx);
      return count;
    }));
  }

  /** Ends all of a person's sessions inside the caller's transaction (a password change, a reset, linking Google). Returns how many ended; the caller writes its own audit row. */
  async endAll(tx: Queryable, userId: string): Promise<number> {
    return (await tx.query('DELETE FROM sessions WHERE user_id = $1', [userId])).rowCount ?? 0;
  }
}
