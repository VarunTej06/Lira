import { ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AccessService } from '../access/access.service';
import type { Me } from '../auth/auth.service';
import type { Queryable } from '../db/db.service';
import type { MetricsService } from '../observability/metrics.service';
import type { ChangesService } from '../realtime/changes.service';
import type { TicketsService } from '../tickets/tickets.service';
import type { ProposedChange } from './actions';
import { AiApplyService } from './apply.service';
import { PreviewConflict } from './preview';
import type { Claimed } from './previews.service';

const me = { user: { id: 'user-1', name: 'Asha Rao' } } as unknown as Me;
const row = (id: number, key: string, space: number, version: number, subtasks: unknown[] = []) => ({
  id: String(id), space_id: String(space), key, parent_id: null, epic_id: null, type: 'task', status: 'todo', priority: 'medium', title: `Title ${key}`, assignee_id: null, rank: 1, doc: { subtasks }, version,
});

/** A transaction that answers the two reads the apply makes, and a ticket service that records what it is asked to write, in order. */
function setup(options: { rows?: ReturnType<typeof row>[]; levels?: Record<string, 'view' | 'edit' | 'manage'>; failUpdate?: Error } = {}) {
  const rows = options.rows ?? [row(1, 'WEB-1', 10, 3), row(7, 'WEB-7', 10, 5), row(20, 'OPS-1', 20, 2)];
  const tx: Queryable = { query: vi.fn(async (sql: string, params: unknown[]) => ({ rows: sql.includes('FROM tickets') ? rows.filter(r => (params[1] as string[]).includes(r.key)) : [{ id: '10', key: 'WEB' }, { id: '20', key: 'OPS' }].filter(s => (params[1] as string[]).includes(s.key)) })) } as never;
  const writes: { op: string; id?: number; body: Record<string, unknown>; caller: Record<string, unknown>; tx: unknown }[] = [];
  const versions = new Map<number, number>();
  const tickets = {
    update: vi.fn(async (_org: string, id: number, body: Record<string, unknown>, caller: Record<string, unknown>, given: unknown) => {
      if (options.failUpdate) throw options.failUpdate;
      writes.push({ op: 'update', id, body, caller, tx: given });
      const version = (versions.get(id) ?? Number(body.version)) + 1;
      versions.set(id, version);
      return { id, version, subtasks: body.subtasks ?? [] };
    }),
    create: vi.fn(async (_org: string, space: number, body: Record<string, unknown>, caller: Record<string, unknown>, given: unknown) => {
      writes.push({ op: 'create', body, caller, tx: given });
      return { id: 100 + writes.length, key: `X-${writes.length}`, spaceId: space };
    }),
  };
  const access = { require: vi.fn(async (_me: Me, _org: string, _kind: string, id: number, _need: string) => options.levels?.[String(id)] ?? 'edit') };
  const publishMany = vi.fn(async () => undefined);
  const inc = vi.fn();
  const service = new AiApplyService(access as unknown as AccessService, tickets as unknown as TicketsService, { publishMany } as unknown as ChangesService, { inc } as unknown as MetricsService);
  const apply = (changes: ProposedChange[], baseVersions: Record<string, number> = { 'WEB-1': 3, 'WEB-7': 5, 'OPS-1': 2 }) =>
    service.apply(tx, { me, orgId: 'org-1', ip: '1.2.3.4', preview: { id: 'preview-1', changes, baseVersions } satisfies Claimed });
  return { apply, writes, tickets, access, service, publishMany, inc, tx };
}

describe('applying a confirmed preview', () => {
  it('runs the changes in the order they were stored, in the one transaction, as the person, marked as Viva', async () => {
    const t = setup();
    const result = await t.apply([
      { kind: 'create_ticket', spaceKey: 'WEB', type: 'task', title: 'First' }, { kind: 'set_status', ticket: 'WEB-1', status: 'inprogress' },
      { kind: 'add_subtasks', ticket: 'OPS-1', titles: ['A'] }, { kind: 'create_ticket', spaceKey: 'OPS', type: 'bug', title: 'Last', parentKey: 'OPS-1' },
    ]);
    expect(t.writes.map(w => [w.op, w.body.title ?? w.body.status ?? (w.body.subtasks as unknown[]).length])).toEqual([['create', 'First'], ['update', 'inprogress'], ['update', 1], ['create', 'Last']]);
    expect(t.writes.every(w => w.tx === t.tx)).toBe(true);
    expect(t.writes[0].caller).toMatchObject({ actor: 'user-1', name: 'Asha Rao', ip: '1.2.3.4', level: 'edit', via: { source: 'viva', previewId: 'preview-1' } });
    expect(t.writes[3].body).toMatchObject({ parentId: 20, status: 'todo', reporter: 'Asha Rao', reporterInitials: 'AR' });
    expect(result.created.map(c => c.spaceId)).toEqual([10, 20]);
  });

  it('gives the version a ticket had, and the version it has after, so an undo can compare', async () => {
    const t = setup();
    const result = await t.apply([{ kind: 'set_status', ticket: 'WEB-1', status: 'inprogress' }, { kind: 'add_subtasks', ticket: 'WEB-1', titles: ['Later'] }, { kind: 'set_status', ticket: 'WEB-7', status: 'done' }]);
    expect(t.writes.map(w => w.body.version)).toEqual([3, 4, 5]); // the second write on WEB-1 uses the version the first one made
    expect(result.updated).toEqual([{ id: 1, key: 'WEB-1', spaceId: 10, version: 5 }, { id: 7, key: 'WEB-7', spaceId: 10, version: 6 }]);
    expect(result.before.map(b => [b.key, b.version, b.status, b.title])).toEqual([['WEB-1', 3, 'todo', 'Title WEB-1'], ['WEB-7', 5, 'todo', 'Title WEB-7']]);
    expect(result.created).toEqual([]);
    expect(result.spaceIds).toEqual([10]);
  });

  it('adds new subtasks after the ones the ticket has, each with its own id', async () => {
    const old = { id: 'old', title: 'Old', completed: true, createdAt: '2026-12-01T00:00:00.000Z' };
    const t = setup({ rows: [row(1, 'WEB-1', 10, 3, [old])] });
    await t.apply([{ kind: 'add_subtasks', ticket: 'WEB-1', titles: ['One', 'Two'] }], { 'WEB-1': 3 });
    const sent = t.writes[0].body.subtasks as { id: string; title: string; completed: boolean }[];
    expect(sent.map(s => s.title)).toEqual(['Old', 'One', 'Two']);
    expect(new Set(sent.map(s => s.id)).size).toBe(3);
    expect(sent.slice(1).every(s => s.completed === false)).toBe(true);
  });

  it('error: checks Edit on every space first, and writes nothing when one is refused', async () => {
    const t = setup({ levels: {} });
    t.access.require.mockImplementation(async (_me, _org, _kind, id) => { if (id === 20) throw new ForbiddenException('You do not have access to this.'); return 'edit'; });
    await expect(t.apply([{ kind: 'set_status', ticket: 'WEB-1', status: 'done' }, { kind: 'set_status', ticket: 'OPS-1', status: 'done' }])).rejects.toBeInstanceOf(ForbiddenException);
    expect(t.writes).toHaveLength(0);
    expect(t.access.require.mock.calls.map(c => [c[2], c[3], c[4]])).toEqual([['space', 10, 'edit'], ['space', 20, 'edit']]);
  });

  it('error: refuses the whole preview, naming the tickets, when one changed since it was made, and writes nothing', async () => {
    const t = setup();
    const err = await t.apply([{ kind: 'set_status', ticket: 'WEB-1', status: 'done' }, { kind: 'set_status', ticket: 'WEB-7', status: 'done' }], { 'WEB-1': 3, 'WEB-7': 4 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PreviewConflict);
    expect((err as PreviewConflict).tickets).toEqual(['WEB-7']);
    expect(t.writes).toHaveLength(0);
  });

  it('error: a ticket that is gone, or a parent that is gone, counts as changed', async () => {
    const t = setup({ rows: [row(1, 'WEB-1', 10, 3)] });
    const err = await t.apply([{ kind: 'set_status', ticket: 'WEB-1', status: 'done' }, { kind: 'create_ticket', spaceKey: 'WEB', type: 'task', title: 'Child', parentKey: 'WEB-9' }, { kind: 'add_subtasks', ticket: 'WEB-8', titles: ['x'] }], { 'WEB-1': 3, 'WEB-8': 1 }).catch((e: unknown) => e);
    expect((err as PreviewConflict).tickets).toEqual(['WEB-9', 'WEB-8']);
  });

  it('error: a stored preview with no version for a ticket it edits is refused, never applied blind', async () => {
    const t = setup();
    await expect(t.apply([{ kind: 'set_status', ticket: 'WEB-1', status: 'done' }], {})).rejects.toBeInstanceOf(PreviewConflict);
    expect(t.writes).toHaveLength(0);
  });

  it('error: a version clash while writing becomes a conflict naming the ticket', async () => {
    const t = setup({ failUpdate: new ConflictException({ code: 'conflict' }) });
    await expect(t.apply([{ kind: 'set_status', ticket: 'WEB-1', status: 'done' }])).rejects.toMatchObject({ tickets: ['WEB-1'] });
  });
});

describe('telling open pages after the commit', () => {
  it('publishes one note per space affected and counts the writes', async () => {
    const t = setup();
    const applied = await t.apply([{ kind: 'set_status', ticket: 'WEB-1', status: 'done' }, { kind: 'set_status', ticket: 'WEB-7', status: 'done' }, { kind: 'create_ticket', spaceKey: 'OPS', type: 'task', title: 'x' }]);
    expect(t.publishMany).not.toHaveBeenCalled(); // the apply itself publishes nothing
    await t.service.announce('org-1', applied);
    expect(t.publishMany).toHaveBeenCalledWith([{ orgId: 'org-1', change: { kind: 'ticket', spaceId: 10 } }, { orgId: 'org-1', change: { kind: 'ticket', spaceId: 20 } }]);
    expect(t.inc).toHaveBeenCalledWith('ticket_writes_total', { action: 'update' }, 2);
    expect(t.inc).toHaveBeenCalledWith('ticket_writes_total', { action: 'create' }, 1);
  });
});
