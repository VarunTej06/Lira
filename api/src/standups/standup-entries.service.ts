import { BadRequestException, ConflictException, ForbiddenException, HttpException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { isAdminRole } from '../access/access.service';
import { roleIn } from '../access/org-access';
import { AuditService } from '../audit/audit.service';
import type { Me } from '../auth/auth.service';
import { DbService, type Queryable } from '../db/db.service';
import { MetricsService } from '../observability/metrics.service';
import { ChangesService } from '../realtime/changes.service';
import { EntryScopeService } from './entry-scope.service';
import { DEFAULT_PAGE, decodeCursor, encodeCursor, type DeleteEntry, type HistoryQuery, type ListEntries, type SaveEntry } from './entry-schemas';

/** Who is acting, and from where (for the audit). */
export interface Actor { me: Me; ip: string }

export interface EntryOut { id: string; userId: string; name: string; day: string; done: string; doing: string; blockers: string; version: number; updatedAt: string; mine: boolean }

interface Row { id: string; user_id: string; name: string; day: string; done: string; doing: string; blockers: string; version: number; updated_at: Date }

/** The name comes from the person's own record, so a rename shows everywhere; someone who has left the organisation is shown as a former member. */
const SELECT = `SELECT e.id, e.user_id, CASE WHEN m.user_id IS NULL THEN 'Former member' ELSE u.name END AS name, to_char(e.day, 'YYYY-MM-DD') AS day,
  e.done, e.doing, e.blockers, e.version, e.updated_at
  FROM standup_entries e JOIN users u ON u.id = e.user_id LEFT JOIN memberships m ON m.org_id = e.org_id AND m.user_id = e.user_id
  WHERE e.org_id = $1 AND e.scope_type = $2 AND e.scope_id = $3`;
const RETURNING = "id, user_id, to_char(day, 'YYYY-MM-DD') AS day, done, doing, blockers, version, updated_at";

const out = (r: Row, me: string): EntryOut => ({
  id: r.id, userId: r.user_id, name: r.name, day: r.day, done: r.done, doing: r.doing, blockers: r.blockers, version: r.version, updatedAt: r.updated_at.toISOString(), mine: r.user_id === me,
});
const conflict = () => new ConflictException({ code: 'conflict', message: 'This note was changed in another window.' });

/**
 * Written stand-up notes (ADR-0013). Everyone who may see a scope reads its notes; each person writes, changes and deletes only their own
 * (their user id is always the session's, and every write names it in its WHERE). An Owner or Admin may delete someone else's note, never edit it.
 */
@Injectable()
export class StandupEntriesService {
  private readonly db: DbService;
  private readonly scopes: EntryScopeService;
  private readonly audit: AuditService;
  private readonly metrics: MetricsService;
  private readonly changes: ChangesService;

  constructor(@Inject(DbService) db: DbService, @Inject(EntryScopeService) scopes: EntryScopeService, @Inject(AuditService) audit: AuditService,
    @Inject(MetricsService) metrics: MetricsService, @Inject(ChangesService) changes: ChangesService) {
    this.db = db;
    this.scopes = scopes;
    this.audit = audit;
    this.metrics = metrics;
    this.changes = changes;
  }

  /** Counts the outcome of a write: done, a stale version, refused (any other 4xx) or failed. */
  private async counted<T>(action: string, work: () => Promise<T>): Promise<T> {
    try {
      const result = await work();
      this.metrics.inc('standup_entry_writes_total', { action, outcome: 'ok' });
      return result;
    } catch (error) {
      const outcome = error instanceof ConflictException ? 'conflict' : error instanceof HttpException ? 'refused' : 'error';
      this.metrics.inc('standup_entry_writes_total', { action, outcome });
      throw error;
    }
  }

  /** Everyone's note for one day of a scope the caller may see, by name. */
  async list(me: Me, orgId: string, q: ListEntries): Promise<{ entries: EntryOut[] }> {
    await this.scopes.resolve(me, orgId, q);
    this.metrics.inc('standup_entry_reads_total', { kind: 'day' });
    return { entries: await this.ofDay(me.user.id, orgId, q) };
  }

  /** The notes of one day, with no access check: the caller has already resolved the scope for the person asking. */
  async ofDay(reader: string, orgId: string, q: ListEntries): Promise<EntryOut[]> {
    const rows = await this.db.query<Row>(`${SELECT} AND e.day = $4 ORDER BY name, e.id`, [orgId, q.scopeType, q.scopeId ?? '', q.day]);
    return rows.rows.map(r => out(r, reader));
  }

  /** Past notes of a scope, newest day first, a page at a time (the cursor is the day and id of the last one). */
  async history(me: Me, orgId: string, q: HistoryQuery): Promise<{ entries: EntryOut[]; nextCursor: string | null }> {
    await this.scopes.resolve(me, orgId, q);
    const after = q.cursor === undefined ? null : decodeCursor(q.cursor);
    if (q.cursor !== undefined && !after) throw new BadRequestException({ code: 'invalid_input', message: 'Some fields need attention.', fields: { cursor: 'Not a place in the list.' } });
    const limit = q.limit ?? DEFAULT_PAGE;
    this.metrics.inc('standup_entry_reads_total', { kind: 'history' });
    const rows = await this.db.query<Row>(
      `${SELECT} AND e.day BETWEEN $4 AND $5 AND ($6::uuid IS NULL OR e.user_id = $6) AND ($7::date IS NULL OR (e.day, e.id) < ($7::date, $8::uuid))
        ORDER BY e.day DESC, e.id DESC LIMIT $9`,
      [orgId, q.scopeType, q.scopeId ?? '', q.from, q.to, q.userId ?? null, after?.day ?? null, after?.id ?? null, limit + 1]);
    const page = rows.rows.slice(0, limit);
    const last = page[page.length - 1];
    return { entries: page.map(r => out(r, me.user.id)), nextCursor: rows.rows.length > limit && last ? encodeCursor(last.day, last.id) : null };
  }

  /** Needs the scope to be visible (404 otherwise) and a role that may write: everyone but a Guest. */
  private async requireWriter(me: Me, orgId: string, scope: { scopeType: ListEntries['scopeType']; scopeId?: string }): Promise<void> {
    await this.scopes.resolve(me, orgId, scope);
    if (roleIn(me, orgId) === 'guest') throw new ForbiddenException('You do not have access to this.');
  }

  /** The first save has no version and makes the note; a later one names the version it read. Either way a mismatch is a 409. */
  async save(w: Actor, orgId: string, input: SaveEntry): Promise<EntryOut> {
    const me = w.me.user.id;
    const scopeId = input.scopeId ?? '';
    const saved = await this.counted('save', async () => {
      await this.requireWriter(w.me, orgId, input);
      return this.db.transaction(async tx => {
        const { version } = input;
        const created = version === undefined;
        const r = version === undefined ? await insertNote(tx, orgId, me, input) : await updateNote(tx, orgId, me, input, version);
        const row = r.rows[0];
        if (!row) throw conflict();
        await this.audit.record({ actor: me, orgId, action: 'standup.entry.save', outcome: 'ok', sourceIp: w.ip, detail: { scopeType: input.scopeType, scopeId, day: input.day, created } }, tx);
        return { ...row, name: w.me.user.name };
      });
    });
    await this.changes.publish(orgId, { kind: 'standup', spaceId: null });
    return out(saved, me);
  }

  /** Deletes the caller's own note when it is the version they read. */
  async removeMine(w: Actor, orgId: string, input: DeleteEntry): Promise<void> {
    const me = w.me.user.id;
    await this.counted('delete', async () => {
      await this.requireWriter(w.me, orgId, input);
      await this.db.transaction(async tx => {
        const r = await tx.query(
          'DELETE FROM standup_entries WHERE org_id = $1 AND user_id = $2 AND scope_type = $3 AND scope_id = $4 AND day = $5 AND version = $6',
          [orgId, me, input.scopeType, input.scopeId ?? '', input.day, input.version]);
        if (r.rowCount === 0) throw conflict();
        await this.audit.record({ actor: me, orgId, action: 'standup.entry.delete', outcome: 'ok', sourceIp: w.ip, detail: { scopeType: input.scopeType, scopeId: input.scopeId ?? '', day: input.day, created: false } }, tx);
      });
    });
    await this.changes.publish(orgId, { kind: 'standup', spaceId: null });
  }

  /** Owner and Admin only: removes anyone's note, and says so in the audit with who did it. They can never change one. */
  async moderate(w: Actor, orgId: string, id: string): Promise<void> {
    await this.counted('moderate', async () => {
      if (!isAdminRole(roleIn(w.me, orgId))) throw new ForbiddenException('You do not have access to this.');
      await this.db.transaction(async tx => {
        const r = await tx.query<{ scope_type: string; scope_id: string; day: string; user_id: string }>(
          "DELETE FROM standup_entries WHERE org_id = $1 AND id = $2 RETURNING scope_type, scope_id, to_char(day, 'YYYY-MM-DD') AS day, user_id", [orgId, id]);
        const gone = r.rows[0];
        if (!gone) throw new NotFoundException('Not found.');
        await this.audit.record({ actor: w.me.user.id, orgId, action: 'standup.entry.moderate', outcome: 'ok', sourceIp: w.ip,
          detail: { scopeType: gone.scope_type, scopeId: gone.scope_id, day: gone.day, created: false, author: gone.user_id } }, tx);
      });
    });
    await this.changes.publish(orgId, { kind: 'standup', spaceId: null });
  }
}

/** A first save. A note that already exists for this person, scope and day is not overwritten: the caller must say which version it read. */
function insertNote(tx: Queryable, orgId: string, me: string, i: SaveEntry) {
  return tx.query<Omit<Row, 'name'>>(
    `INSERT INTO standup_entries (org_id, scope_type, scope_id, user_id, day, done, doing, blockers) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (org_id, scope_type, scope_id, user_id, day) DO NOTHING RETURNING ${RETURNING}`,
    [orgId, i.scopeType, i.scopeId ?? '', me, i.day, i.done, i.doing, i.blockers]);
}

function updateNote(tx: Queryable, orgId: string, me: string, i: SaveEntry, version: number) {
  return tx.query<Omit<Row, 'name'>>(
    `UPDATE standup_entries SET done = $6, doing = $7, blockers = $8, version = version + 1, updated_at = now()
      WHERE org_id = $1 AND user_id = $2 AND scope_type = $3 AND scope_id = $4 AND day = $5 AND version = $9
      RETURNING ${RETURNING}`,
    [orgId, me, i.scopeType, i.scopeId ?? '', i.day, i.done, i.doing, i.blockers, version]);
}
