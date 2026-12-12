import { BadRequestException, ConflictException, ForbiddenException, HttpException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AccessService, atLeast, isAdminRole } from '../access/access.service';
import type { Me } from '../auth/auth.service';
import { AuditService } from '../audit/audit.service';
import { DbService, type Queryable } from '../db/db.service';
import { MetricsService } from '../observability/metrics.service';
import { ChangesService, type Change } from '../realtime/changes.service';
import { sprintMoveRecords } from '../tickets/serverOwned';
import type { CloseSprint, PatchSprint } from './schemas';

/** Who is writing, and from where (for the audit). */
export interface Writer { me: Me; ip: string }

export interface SprintOut {
  scope: string; key: string; goal: string | null; capacity: number | null; spaceIds: number[] | null; retro: unknown;
  planned: boolean; def: { end: string; kind: string; name: string | null } | null;
  completedAt: string | null; completedBy: string | null; deletedAt: string | null; version: number; updatedAt: string;
}

interface Row {
  scope: string; key: string; goal: string | null; capacity: number | null; space_ids: number[] | null; retro: unknown; planned: boolean;
  ends_on: string | null; kind: string | null; name: string | null; completed_at: Date | null; completed_by_name: string | null; deleted_at: Date | null; version: number; updated_at: Date;
}

const SELECT = `SELECT s.scope, s.key, s.goal, s.capacity, s.space_ids, s.retro, s.planned, to_char(s.ends_on, 'YYYY-MM-DD') AS ends_on, s.kind, s.name,
  s.completed_at, u.name AS completed_by_name, s.deleted_at, s.version, s.updated_at
  FROM sprints s LEFT JOIN users u ON u.id = s.completed_by WHERE s.org_id = $1`;

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);
const out = (r: Row): SprintOut => ({
  scope: r.scope, key: r.key, goal: r.goal, capacity: r.capacity, spaceIds: r.space_ids, retro: r.retro, planned: r.planned,
  def: r.ends_on && r.kind ? { end: r.ends_on, kind: r.kind, name: r.name } : null,
  completedAt: iso(r.completed_at), completedBy: r.completed_by_name, deletedAt: iso(r.deleted_at), version: r.version, updatedAt: r.updated_at.toISOString(),
});

const invalid = (field: string, message: string) => new BadRequestException({ code: 'invalid_input', message: 'Some fields need attention.', fields: { [field]: message } });
const conflict = () => new ConflictException({ code: 'conflict', message: 'Someone changed this sprint since you opened it. Reload it and try again.' });

/** What a PATCH leaves a stored row as: each field the request names replaces the stored one (null clears it). */
interface Fields { goal: string | null; capacity: number | null; retro: unknown; spaceIds: number[] | null; planned: boolean; endsOn: string | null; kind: string | null; name: string | null; deleted: boolean }

function merged(current: Row | undefined, input: PatchSprint): Fields {
  const was: Fields = {
    goal: current?.goal ?? null, capacity: current?.capacity ?? null, retro: current?.retro ?? null, spaceIds: current?.space_ids ?? null,
    planned: current?.planned ?? false, endsOn: current?.ends_on ?? null, kind: current?.kind ?? null, name: current?.name ?? null, deleted: current?.deleted_at != null,
  };
  const def = input.def === undefined ? { endsOn: was.endsOn, kind: was.kind, name: was.name } : { endsOn: input.def?.end ?? null, kind: input.def?.kind ?? null, name: input.def?.name ?? null };
  const planned = input.planned ?? was.planned;
  return {
    goal: input.goal === undefined ? was.goal : input.goal === null || input.goal.trim() === '' ? null : input.goal,
    capacity: input.capacity === undefined ? was.capacity : input.capacity, retro: input.retro === undefined ? was.retro : input.retro,
    spaceIds: input.spaceIds === undefined ? was.spaceIds : input.spaceIds === null || input.spaceIds.length === 0 ? null : input.spaceIds,
    planned, ...def,
    // Planning a sprint or defining a custom one again brings back a sprint that was deleted.
    deleted: was.deleted && input.planned !== true && !input.def,
  };
}

/** The sprints of an organisation. Every query carries the organisation, so one organisation can never reach another's sprints. */
@Injectable()
export class SprintsService {
  private readonly db: DbService;
  private readonly access: AccessService;
  private readonly audit: AuditService;
  private readonly metrics: MetricsService;
  private readonly changes: ChangesService;

  constructor(@Inject(DbService) db: DbService, @Inject(AccessService) access: AccessService, @Inject(AuditService) audit: AuditService,
    @Inject(MetricsService) metrics: MetricsService, @Inject(ChangesService) changes: ChangesService) {
    this.db = db;
    this.access = access;
    this.audit = audit;
    this.metrics = metrics;
    this.changes = changes;
  }

  /**
   * Every sprint of the organisation, except those of a space the person cannot see. One for all spaces is shown to every member but a Guest:
   * its goal, capacity and retro speak for the whole organisation, which a Guest invited to one space should not read (owner, 12 Dec 2026).
   */
  async list(me: Me, orgId: string): Promise<{ sprints: SprintOut[] }> {
    const guest = this.access.role(me, orgId) === 'guest';
    const seen = await this.access.visible(me, orgId, 'space');
    const rows = await this.db.query<Row>(`${SELECT} ORDER BY s.key, s.scope`, [orgId]);
    return { sprints: rows.rows.filter(r => (r.scope === 'all' ? !guest : seen === 'all' || seen.has(r.scope))).map(out) };
  }

  /** Counts the outcome of a write, whatever it is: done, refused (a 4xx) or failed. */
  private async counted<T>(action: string, work: () => Promise<T>): Promise<T> {
    try {
      const result = await work();
      this.metrics.inc('sprint_writes_total', { action, outcome: 'ok' });
      return result;
    } catch (error) {
      this.metrics.inc('sprint_writes_total', { action, outcome: error instanceof HttpException ? 'refused' : 'error' });
      throw error;
    }
  }

  async update(w: Writer, orgId: string, scope: string, key: string, input: PatchSprint): Promise<SprintOut> {
    const row = await this.counted('update', () => this.db.transaction(async tx => {
      await this.requireSpace(tx, orgId, scope);
      this.requireValid(scope, key, input);
      const found = await tx.query<Row>(`${SELECT} AND s.scope = $2 AND s.key = $3 FOR UPDATE OF s`, [orgId, scope, key]);
      const current = found.rows[0];
      // Manage on the spaces the sprint covers, as for closing; the spaces it is being given need it too, so nobody widens a sprint over spaces they do not manage.
      await this.requireManage(tx, w.me, orgId, scope, current?.space_ids ?? null);
      if (input.spaceIds?.length) await this.requireManage(tx, w.me, orgId, scope, input.spaceIds);
      if (input.version !== undefined && input.version !== current?.version) throw conflict();
      const f = merged(current, input);
      const params = [orgId, scope, key, f.goal, f.capacity, f.spaceIds, f.retro === null ? null : JSON.stringify(f.retro), f.planned, f.endsOn, f.kind, f.name, f.deleted, w.me.user.id];
      await tx.query(
        `INSERT INTO sprints (org_id, scope, key, goal, capacity, space_ids, retro, planned, ends_on, kind, name, deleted_at, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9::date, $10, $11, CASE WHEN $12 THEN now() END, $13)
         ON CONFLICT (org_id, scope, key) DO UPDATE SET goal = EXCLUDED.goal, capacity = EXCLUDED.capacity, space_ids = EXCLUDED.space_ids, retro = EXCLUDED.retro,
           planned = EXCLUDED.planned, ends_on = EXCLUDED.ends_on, kind = EXCLUDED.kind, name = EXCLUDED.name, deleted_at = EXCLUDED.deleted_at,
           updated_by = EXCLUDED.updated_by, version = sprints.version + 1, updated_at = now()`, params);
      await this.audit.record({ actor: w.me.user.id, orgId, action: 'sprint.update', outcome: 'ok', sourceIp: w.ip, detail: { scope, sprint: key, fields: Object.keys(input).filter(k => k !== 'version').join(',') } }, tx);
      return must1(await tx.query<Row>(`${SELECT} AND s.scope = $2 AND s.key = $3`, [orgId, scope, key]));
    }));
    await this.changes.publish(orgId, { kind: 'sprint', spaceId: null });
    return out(row);
  }

  async remove(w: Writer, orgId: string, key: string): Promise<void> {
    this.access.requireAdmin(w.me, orgId);
    await this.counted('delete', () => this.db.transaction(async tx => {
      const marked = await tx.query(
        `UPDATE sprints SET deleted_at = now(), goal = NULL, capacity = NULL, retro = NULL, planned = false, ends_on = NULL, kind = NULL, name = NULL, space_ids = NULL,
           completed_at = NULL, completed_by = NULL, updated_by = $3, version = version + 1, updated_at = now() WHERE org_id = $1 AND key = $2`, [orgId, key, w.me.user.id]);
      // The app treats a month as deleted only through its all-spaces row, so that row is there whatever other rows existed.
      await tx.query('INSERT INTO sprints (org_id, scope, key, deleted_at, updated_by) VALUES ($1, $2, $3, now(), $4) ON CONFLICT (org_id, scope, key) DO NOTHING', [orgId, 'all', key, w.me.user.id]);
      await this.audit.record({ actor: w.me.user.id, orgId, action: 'sprint.delete', outcome: 'ok', sourceIp: w.ip, detail: { sprint: key, rows: marked.rowCount ?? 0 } }, tx);
    }));
    await this.changes.publish(orgId, { kind: 'sprint', spaceId: null });
  }

  /**
   * Closes a sprint for a scope in one transaction: every unfinished ticket of it moves to `target`, the sprint is stamped closed by the
   * server's clock (and keeps the retro the request carries, so a Member with Manage need not be an admin to save it), and one audit row records the count. If anything fails, nothing is changed.
   */
  async close(w: Writer, orgId: string, scope: string, key: string, { target, retro }: CloseSprint): Promise<{ moved: number; completedAt: string }> {
    this.access.role(w.me, orgId);
    if (target === key) throw invalid('target', 'Choose a different sprint to move the open tickets to.');
    const done = await this.counted('close', () => this.db.transaction(async tx => {
      await this.requireSpace(tx, orgId, scope);
      await tx.query('INSERT INTO sprints (org_id, scope, key, updated_by) VALUES ($1, $2, $3, $4) ON CONFLICT (org_id, scope, key) DO NOTHING', [orgId, scope, key, w.me.user.id]);
      const row = must1(await tx.query<{ completed_at: Date | null; space_ids: number[] | null }>('SELECT completed_at, space_ids FROM sprints WHERE org_id = $1 AND scope = $2 AND key = $3 FOR UPDATE', [orgId, scope, key]));
      if (row.completed_at) throw new ConflictException({ code: 'already_closed', message: 'This sprint is already closed.' });
      const spaces = await this.requireManage(tx, w.me, orgId, scope, row.space_ids);
      const moved = await this.moveTickets(tx, orgId, spaces, key, target, { id: w.me.user.id, name: w.me.user.name });
      const stamped = must1(await tx.query<{ completed_at: Date }>(
        `UPDATE sprints SET completed_at = now(), completed_by = $4, updated_by = $4, retro = COALESCE($5::jsonb, retro), version = version + 1, updated_at = now()
          WHERE org_id = $1 AND scope = $2 AND key = $3 RETURNING completed_at`, [orgId, scope, key, w.me.user.id, retro ? JSON.stringify(retro) : null]));
      await this.audit.record({ actor: w.me.user.id, orgId, action: 'sprint.close', outcome: 'ok', sourceIp: w.ip,
        detail: { scope, sprint: key, target, moved: moved.length, spaces: [...new Set(moved)].length } }, tx);
      return { moved, completedAt: stamped.completed_at.toISOString() };
    }));
    const notes: { orgId: string; change: Change }[] = [{ orgId, change: { kind: 'sprint', spaceId: null } }];
    for (const spaceId of new Set(done.moved)) notes.push({ orgId, change: { kind: 'ticket', spaceId } });
    await this.changes.publishMany(notes);
    return { moved: done.moved.length, completedAt: done.completedAt };
  }

  private requireValid(scope: string, key: string, input: PatchSprint): void {
    if (input.spaceIds && scope !== 'all') throw invalid('spaceIds', 'Only a sprint for all spaces names its spaces.');
    if (!input.def) return;
    if (scope !== 'all' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) throw invalid('def', 'Only a custom sprint for all spaces has a definition.');
    if (input.def.end < key) throw invalid('def', 'The end cannot be before the start.');
  }

  /** A sprint of one space needs that space to be in the organisation; "not found" otherwise. */
  private async requireSpace(tx: Queryable, orgId: string, scope: string): Promise<void> {
    if (scope === 'all') return;
    if ((await tx.query('SELECT 1 FROM spaces WHERE org_id = $1 AND id = $2', [orgId, scope])).rowCount === 0) throw new NotFoundException('Not found.');
  }

  /** The spaces a close covers: the one space, the ones the sprint names, or every space of the organisation. */
  private async spacesOf(tx: Queryable, orgId: string, scope: string, named: number[] | null): Promise<number[]> {
    if (scope !== 'all') return [Number(scope)];
    if (named?.length) return named;
    return (await tx.query<{ id: string }>('SELECT id FROM spaces WHERE org_id = $1', [orgId])).rows.map(r => Number(r.id));
  }

  /** An Owner or Admin may change or close anything; anyone else needs Manage on every space the sprint covers (and at least one). */
  private async requireManage(tx: Queryable, me: Me, orgId: string, scope: string, named: number[] | null): Promise<number[]> {
    const spaces = await this.spacesOf(tx, orgId, scope, named);
    if (isAdminRole(this.access.role(me, orgId))) return spaces;
    const held = await this.access.visible(me, orgId, 'space');
    const manages = held !== 'all' && spaces.length > 0 && spaces.every(id => atLeast(held.get(String(id)) ?? 'none', 'manage'));
    if (!manages) throw new ForbiddenException('You do not have access to this.');
    return spaces;
  }

  /** Moves the unfinished sprint work of the spaces from `key` to `target` with one read and one write. Returns the space of each ticket moved. */
  private async moveTickets(tx: Queryable, orgId: string, spaces: number[], key: string, target: string, who: { id: string; name: string }): Promise<number[]> {
    const found = await tx.query<{ id: string; space_id: string; doc: Record<string, unknown> }>(
      `SELECT id, space_id, doc FROM tickets WHERE org_id = $1 AND space_id = ANY($2::bigint[]) AND type <> 'epic' AND lower(status) <> 'done'
         AND COALESCE(NULLIF(doc->>'sprint', ''), to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM')) = $3 /* an old ticket names no sprint: its UTC creation month */ ORDER BY id FOR UPDATE`, [orgId, spaces, key]);
    if (found.rows.length === 0) return [];
    const at = new Date();
    const patches = found.rows.map(t => ({ id: Number(t.id), patch: sprintMoveRecords(t.doc, key, target, who, at) }));
    await tx.query(
      `UPDATE tickets t SET doc = t.doc || u.patch, version = t.version + 1, updated_at = now()
         FROM jsonb_to_recordset($2::jsonb) AS u(id bigint, patch jsonb) WHERE t.org_id = $1 AND t.id = u.id`, [orgId, JSON.stringify(patches)]);
    return found.rows.map(t => Number(t.space_id));
  }
}

/** The first row of a result that must have one. */
function must1<T>(result: { rows: T[] }): T {
  const [first] = result.rows;
  if (first === undefined) throw new NotFoundException('Not found.');
  return first;
}
