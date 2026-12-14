import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MetricsService } from '../observability/metrics.service';
import { ChangesService } from '../realtime/changes.service';
import { ADMIN_URL, startRealDb, type RealDb } from '../testing/realDb';
import type { AiHttp } from './providers';

// Plainly not a real key, so secret scanners do not mistake it for one; the tests only check it never leaks.
const KEY = 'fake-provider-key-for-tests';
const ticket = { type: 'task', status: 'todo', priority: 'medium', rank: 1, description: 'PRIVATE DESCRIPTION', reporter: 'Test', reporterInitials: 'T', labels: [], subtasks: [], comments: [], activity: [], linkedIssues: [], watchers: [] };
const code = (r: { body: unknown }) => (r.body as { error?: { code: string } }).error?.code;
type Person = { orgId: string; userId: string; session: Record<string, string> };
type Change = Record<string, unknown>;

const TITLE = 'SENTINEL-TITLE-of-a-ticket';
const REPLY = 'SENTINEL-REPLY-from-model';
const NEW_TITLE = 'SENTINEL-PROPOSED-title';

/** The provider that answers in these tests: what it says next is set by the test. */
const fakeProvider = () => {
  const state = { text: '' };
  const http: AiHttp = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: state.text } }], usage: { prompt_tokens: 20, completion_tokens: 5 } }), { status: 200 }));
  return { http, say: (changes: Change[]) => { state.text = JSON.stringify({ reply: REPLY, changes }); } };
};

describe.skipIf(!ADMIN_URL)('undoing what Viva did, on a real database', () => {
  const model = fakeProvider();
  let db: RealDb;
  beforeAll(async () => { db = await startRealDb({ aiHttp: model.http, env: { AI_PROVIDERS: 'openai', OPENAI_API_KEY: KEY, AI_PER_USER_PER_HOUR: '100', AI_CONFIRM_PER_USER_PER_HOUR: '6', AI_DEFAULT_MONTHLY_TOKEN_BUDGET: '1000000' } }); });
  afterAll(async () => { await db?.stop(); });

  const base = (orgId: string) => `/api/orgs/${orgId}`;
  const setup = async (email: string) => {
    const owner = await db.signUp(email);
    await db.rows('INSERT INTO ai_settings (org_id, enabled, writes_enabled) VALUES ($1, true, true)', [owner.orgId]);
    return owner;
  };
  const makeSpace = async (owner: Person, key: string) =>
    ((await db.call('POST', `${base(owner.orgId)}/spaces`, { key, name: key, icon: 'rocket', color: '#336699' }, owner.session)).body as { id: number }).id;
  const addTicket = async (owner: Person, spaceId: number, extra: Change = {}) =>
    ((await db.call('POST', `${base(owner.orgId)}/spaces/${spaceId}/tickets`, { ...ticket, title: TITLE, ...extra }, owner.session)).body as { id: number; key: string });
  const patch = (owner: Person, id: number, body: Change) => db.call('PATCH', `${base(owner.orgId)}/tickets/${id}`, body, owner.session);
  const propose = async (p: Person, changes: Change[]) => {
    model.say(changes);
    const r = await db.call('POST', `${base(p.orgId)}/ai/message`, { message: 'Please tidy up' }, p.session);
    return (r.body as { preview?: { id: string } }).preview?.id ?? '';
  };
  const confirm = (p: Person, previewId: string) => db.call('POST', `${base(p.orgId)}/ai/confirm`, { previewId }, p.session);
  const undo = (p: Person, undoId: unknown, orgId = p.orgId) => db.call('POST', `${base(orgId)}/ai/undo`, { undoId }, p.session);
  /** Proposes, confirms, and gives back the undo id. */
  const act = async (p: Person, changes: Change[]) => {
    const previewId = await propose(p, changes);
    const r = await confirm(p, previewId);
    expect(r.status).toBe(200);
    return { previewId, undoId: (r.body as { undoId: string }).undoId, body: r.body as { undoId: string; undoUntil: string } };
  };
  /** Every ticket as stored, without the two columns an edit always moves. */
  const snapshot = (orgId: string) => db.rows<{ j: Record<string, unknown> }>("SELECT to_jsonb(t) - 'version' - 'updated_at' AS j FROM tickets t WHERE org_id = $1 ORDER BY id", [orgId]).then(r => r.map(x => x.j));
  const rows = (orgId: string) => db.rows<{ key: string; status: string; version: number }>('SELECT key, status, version FROM tickets WHERE org_id = $1 ORDER BY id', [orgId]);
  const audit = (orgId: string, action: string) => db.rows<{ detail: Record<string, unknown>; outcome: string }>('SELECT detail, outcome FROM audit_log WHERE org_id = $1 AND action = $2 ORDER BY id', [orgId, action]);
  const undoRow = async (id: string) => (await db.rows<{ undone_at: Date | null; expires_at: Date; created_at: Date }>('SELECT undone_at, expires_at, created_at FROM ai_undo WHERE id = $1', [id]))[0];
  const status = (key: string, to: string): Change => ({ kind: 'set_status', ticket: key, status: to });
  const member = async (owner: Person, email: string, spaceId: number) => {
    const who = await db.addMember(owner, email, 'member');
    await db.call('POST', `${base(owner.orgId)}/grants`, { subjectType: 'user', subjectId: who.userId, kind: 'space', objectId: String(spaceId), level: 'edit' }, owner.session);
    return who;
  };

  it('stores the undo with the confirm, for a day, and answers with what the app needs', async () => {
    const owner = await setup('undo-store@example.com');
    const space = await makeSpace(owner, 'STOR');
    await addTicket(owner, space);
    const { previewId, undoId, body } = await act(owner, [status('STOR-1', 'inprogress'), { kind: 'create_ticket', spaceKey: 'STOR', type: 'task', title: NEW_TITLE }]);
    const row = await undoRow(undoId);
    expect(row.undone_at).toBeNull();
    expect(row.expires_at.getTime() - row.created_at.getTime()).toBe(24 * 3_600_000);
    expect(new Date(body.undoUntil).getTime()).toBe(row.expires_at.getTime());
    expect(await db.rows('SELECT after_versions, created, preview_id FROM ai_undo WHERE id = $1', [undoId])).toMatchObject([{ preview_id: previewId, after_versions: { [String((await db.rows<{ id: string }>('SELECT id FROM tickets WHERE key = $1 AND org_id = $2', ['STOR-1', owner.orgId]))[0].id)]: 2 } }]);
  });

  it('puts an edited ticket back exactly and removes the one Viva made, undoing a status, a subtask and a creation together', async () => {
    const owner = await setup('undo-exact@example.com');
    const space = await makeSpace(owner, 'EXAC');
    await addTicket(owner, space);
    await addTicket(owner, space, { title: 'Second' });
    const before = await snapshot(owner.orgId);
    const { undoId } = await act(owner, [status('EXAC-1', 'inprogress'), { kind: 'add_subtasks', ticket: 'EXAC-2', titles: ['One', 'Two'] }, { kind: 'create_ticket', spaceKey: 'EXAC', type: 'bug', title: NEW_TITLE, parentKey: 'EXAC-1' }]);
    expect(await snapshot(owner.orgId)).not.toEqual(before);
    const seen: string[] = [];
    const publish = vi.spyOn(db.app.get(ChangesService), 'publishMany').mockImplementation(async () => { seen.push((await rows(owner.orgId)).map(t => t.key).join()); });
    try {
      const r = await undo(owner, undoId);
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ undoId, restored: [{ key: 'EXAC-1', version: 3 }, { key: 'EXAC-2', version: 3 }], removed: [{ key: 'EXAC-3' }] });
      expect(publish).toHaveBeenCalledTimes(1); // once, for the one space, after the commit
      expect(seen).toEqual(['EXAC-1,EXAC-2']);
    } finally { publish.mockRestore(); }
    expect(await snapshot(owner.orgId)).toEqual(before); // columns and the whole document: status, title, subtasks, history
    expect(await rows(owner.orgId)).toMatchObject([{ status: 'todo', version: 3 }, { status: 'todo', version: 3 }]);
    expect((await undoRow(undoId)).undone_at).not.toBeNull();
    expect(db.app.get(MetricsService).render()).toMatch(/ai_undo_total\{outcome="ok"\} \d+/);
  });

  it('writes the normal audit rows as Viva with the undo marked, and no ticket text anywhere', async () => {
    const owner = await setup('undo-audit@example.com');
    const space = await makeSpace(owner, 'AUDI');
    await addTicket(owner, space);
    const { previewId, undoId } = await act(owner, [status('AUDI-1', 'inprogress'), { kind: 'create_ticket', spaceKey: 'AUDI', type: 'task', title: NEW_TITLE }]);
    expect((await undo(owner, undoId)).status).toBe(200);
    expect((await audit(owner.orgId, 'ticket.update')).slice(-1)[0].detail).toMatchObject({ via: 'viva', previewId, undo: true });
    expect((await audit(owner.orgId, 'ticket.delete'))[0].detail).toMatchObject({ via: 'viva', previewId, undo: true });
    expect(await audit(owner.orgId, 'ai.undo')).toMatchObject([{ outcome: 'ok', detail: { undoId, previewId, restored: 1, removed: 1 } }]);
    const everything = JSON.stringify(await db.rows('SELECT action, detail FROM audit_log WHERE org_id = $1', [owner.orgId])) + db.app.get(MetricsService).render();
    for (const secret of [NEW_TITLE, TITLE, REPLY, 'PRIVATE DESCRIPTION']) expect(everything).not.toContain(secret);
  });

  it('refuses with 409 naming the ticket when someone changed it since, changes nothing, and leaves the undo unused', async () => {
    const owner = await setup('undo-conflict@example.com');
    const space = await makeSpace(owner, 'CONF');
    const first = await addTicket(owner, space);
    await addTicket(owner, space, { title: 'Second' });
    const { undoId } = await act(owner, [status('CONF-1', 'inprogress'), status('CONF-2', 'inprogress'), { kind: 'create_ticket', spaceKey: 'CONF', type: 'task', title: NEW_TITLE }]);
    expect((await patch(owner, first.id, { version: 2, priority: 'high' })).status).toBe(200);
    const after = await snapshot(owner.orgId);
    const r = await undo(owner, undoId);
    expect([r.status, code(r)]).toEqual([409, 'ai_undo_conflict']);
    expect((r.body as { error: { message: string } }).error.message).toContain('CONF-1');
    expect((r.body as { error: { message: string } }).error.message).not.toContain('CONF-2');
    expect(await snapshot(owner.orgId)).toEqual(after); // all or nothing: the untouched ticket and the created one are as they were
    expect((await undoRow(undoId)).undone_at).toBeNull();
    expect(code(await undo(owner, undoId))).toBe('ai_undo_conflict'); // still not used up
    expect(await audit(owner.orgId, 'ai.undo')).toMatchObject([{ outcome: 'denied', detail: { undoId, reason: 'conflict', tickets: 'CONF-1' } }, { outcome: 'denied' }]);
    expect(db.app.get(MetricsService).render()).toMatch(/ai_undo_total\{outcome="conflict"\} \d+/);
  });

  it('refuses when the ticket Viva made was edited, got a child, or got a file, since', async () => {
    const owner = await setup('undo-made@example.com');
    const space = await makeSpace(owner, 'MADE');
    await addTicket(owner, space);
    const edited = await act(owner, [{ kind: 'create_ticket', spaceKey: 'MADE', type: 'task', title: 'Made one' }]);
    const madeId = (await db.rows<{ id: string }>("SELECT id FROM tickets WHERE key = 'MADE-2' AND org_id = $1", [owner.orgId]))[0].id;
    await patch(owner, Number(madeId), { version: 1, priority: 'high' });
    expect([(await undo(owner, edited.undoId)).status, (await rows(owner.orgId)).length]).toEqual([409, 2]);
    const parent = await act(owner, [{ kind: 'create_ticket', spaceKey: 'MADE', type: 'task', title: 'Parent' }]);
    const parentId = (await db.rows<{ id: string }>("SELECT id FROM tickets WHERE key = 'MADE-3' AND org_id = $1", [owner.orgId]))[0].id;
    await addTicket(owner, space, { parentId: Number(parentId) });
    const r = await undo(owner, parent.undoId);
    expect([r.status, code(r)]).toEqual([409, 'ai_undo_conflict']);
    expect((r.body as { error: { message: string } }).error.message).toContain('MADE-3');
    const filed = await act(owner, [{ kind: 'create_ticket', spaceKey: 'MADE', type: 'task', title: 'Filed' }]);
    const filedId = (await db.rows<{ id: string }>("SELECT id FROM tickets WHERE key = 'MADE-5' AND org_id = $1", [owner.orgId]))[0].id;
    await db.rows("INSERT INTO attachments (org_id, ticket_id, name, size, content_type, blob_path, status, created_by) VALUES ($1, $2, 'f.txt', 1, 'text/plain', 'p/f', 'clean', $3)", [owner.orgId, filedId, owner.userId]);
    expect((await undo(owner, filed.undoId)).status).toBe(409);
    expect((await rows(owner.orgId)).map(t => t.key)).toEqual(['MADE-1', 'MADE-2', 'MADE-3', 'MADE-4', 'MADE-5']);
  });

  it('is single use: undoing again is 409 ai_undo_used, and two at the same time apply once', async () => {
    const owner = await setup('undo-once@example.com');
    const space = await makeSpace(owner, 'ONCE');
    await addTicket(owner, space);
    const { undoId } = await act(owner, [status('ONCE-1', 'inprogress')]);
    const both = await Promise.all([undo(owner, undoId), undo(owner, undoId)]);
    expect(both.map(r => r.status).sort()).toEqual([200, 409]);
    expect(code(both.find(r => r.status === 409) ?? both[0])).toBe('ai_undo_used');
    expect(await rows(owner.orgId)).toMatchObject([{ status: 'todo', version: 3 }]); // 1, then Viva's edit, then one restore (not two)
    const again = await undo(owner, undoId);
    expect([again.status, code(again)]).toEqual([409, 'ai_undo_used']);
    expect(db.app.get(MetricsService).render()).toMatch(/ai_undo_total\{outcome="used"\} \d+/);
  });

  it('refuses after a day with 410 and changes nothing', async () => {
    const owner = await setup('undo-expiry@example.com');
    const space = await makeSpace(owner, 'EXPI');
    await addTicket(owner, space);
    const { undoId } = await act(owner, [status('EXPI-1', 'inprogress')]);
    await db.rows("UPDATE ai_undo SET expires_at = now() - interval '1 second' WHERE id = $1", [undoId]);
    const late = await undo(owner, undoId);
    expect([late.status, code(late)]).toEqual([410, 'ai_undo_expired']);
    expect(await rows(owner.orgId)).toMatchObject([{ status: 'inprogress' }]);
    expect(db.app.get(MetricsService).render()).toMatch(/ai_undo_total\{outcome="expired"\} \d+/);
  });

  it('is 404 for another person, another organisation, an unknown id, and a body that is not an undo id is 400', async () => {
    const a = await setup('undo-tenant-a@example.com');
    const b = await setup('undo-tenant-b@example.com');
    const space = await makeSpace(a, 'TENA');
    await addTicket(a, space);
    const colleague = await member(a, 'undo-tenant-colleague@example.com', space);
    const { undoId } = await act(a, [status('TENA-1', 'inprogress')]);
    for (const [who, org] of [[colleague, a.orgId], [b, b.orgId], [b, a.orgId]] as const) expect((await undo(who, undoId, org)).status).toBe(404);
    expect((await undo(a, '00000000-0000-4000-8000-000000000000')).status).toBe(404);
    expect((await undo(a, 'not-a-uuid')).status).toBe(400);
    expect((await db.call('POST', `${base(a.orgId)}/ai/undo`, { undoId, extra: 1 }, a.session)).status).toBe(400);
    expect((await undoRow(undoId)).undone_at).toBeNull();
    expect(await rows(a.orgId)).toMatchObject([{ status: 'inprogress' }]);
    expect((await undo(a, undoId)).status).toBe(200);
  });

  it('refuses a person who has lost Edit on the space since, without consuming the undo', async () => {
    const owner = await setup('undo-access@example.com');
    const space = await makeSpace(owner, 'ACCE');
    await addTicket(owner, space);
    const editor = await member(owner, 'undo-access-editor@example.com', space);
    const { undoId } = await act(editor, [status('ACCE-1', 'inprogress')]);
    await db.rows("UPDATE grants SET level = 'view' WHERE org_id = $1 AND subject_id = $2", [owner.orgId, editor.userId]);
    expect((await undo(editor, undoId)).status).toBe(403); // can still see the space, cannot change it
    await db.rows('DELETE FROM grants WHERE org_id = $1 AND subject_id = $2', [owner.orgId, editor.userId]);
    expect((await undo(editor, undoId)).status).toBe(404);
    expect(await rows(owner.orgId)).toMatchObject([{ status: 'inprogress' }]);
    expect((await undoRow(undoId)).undone_at).toBeNull();
    expect(await audit(owner.orgId, 'ai.undo')).toMatchObject([{ outcome: 'denied', detail: { reason: 'denied' } }, { outcome: 'denied' }]);
    expect(db.app.get(MetricsService).render()).toMatch(/ai_undo_total\{outcome="denied"\} \d+/);
  });

  it('does not undo into a status only Manage may set: an Edit-level person is refused the same way as by hand, and the undo stays unused', async () => {
    const owner = await setup('undo-status@example.com');
    const space = await makeSpace(owner, 'STAT');
    await addTicket(owner, space);
    const manager = await db.addMember(owner, 'undo-status-manager@example.com', 'member');
    await db.call('POST', `${base(owner.orgId)}/grants`, { subjectType: 'user', subjectId: manager.userId, kind: 'space', objectId: String(space), level: 'manage' }, owner.session);
    const { undoId } = await act(manager, [status('STAT-1', 'done')]); // todo to done is two steps: Manage only
    await db.rows("UPDATE grants SET level = 'edit' WHERE org_id = $1 AND subject_id = $2", [owner.orgId, manager.userId]);
    const r = await undo(manager, undoId);
    expect([r.status, code(r)]).toEqual([400, 'status_step']);
    expect(await rows(owner.orgId)).toMatchObject([{ status: 'done', version: 2 }]);
    expect((await undoRow(undoId)).undone_at).toBeNull();
    await db.rows("UPDATE grants SET level = 'manage' WHERE org_id = $1 AND subject_id = $2", [owner.orgId, manager.userId]);
    expect((await undo(manager, undoId)).status).toBe(200);
    expect(await rows(owner.orgId)).toMatchObject([{ status: 'todo' }]);
  });

  it('still answers with what was done when telling open pages fails after the commit, for confirm and for undo', async () => {
    const owner = await setup('undo-announce@example.com');
    const space = await makeSpace(owner, 'ANNO');
    await addTicket(owner, space);
    const publish = vi.spyOn(db.app.get(ChangesService), 'publishMany').mockRejectedValue(new Error('hub down'));
    try {
      const previewId = await propose(owner, [status('ANNO-1', 'inprogress')]);
      const confirmed = await confirm(owner, previewId);
      expect(confirmed.status).toBe(200);
      const undoId = (confirmed.body as { undoId: string }).undoId;
      expect(await rows(owner.orgId)).toMatchObject([{ status: 'inprogress' }]);
      expect((await undo(owner, undoId)).status).toBe(200);
      expect(await rows(owner.orgId)).toMatchObject([{ status: 'todo' }]);
      expect(publish).toHaveBeenCalledTimes(2);
    } finally { publish.mockRestore(); }
  });

  it('still undoes with Viva writes off, as a safety valve, but not with Viva off', async () => {
    const owner = await setup('undo-off@example.com');
    const space = await makeSpace(owner, 'OFFW');
    await addTicket(owner, space);
    const { undoId } = await act(owner, [status('OFFW-1', 'inprogress')]);
    await db.rows('UPDATE ai_settings SET enabled = false WHERE org_id = $1', [owner.orgId]);
    const off = await undo(owner, undoId);
    expect([off.status, code(off)]).toEqual([403, 'ai_off']);
    expect((await undoRow(undoId)).undone_at).toBeNull();
    await db.rows('UPDATE ai_settings SET enabled = true, writes_enabled = false WHERE org_id = $1', [owner.orgId]);
    expect((await undo(owner, undoId)).status).toBe(200);
    expect(await rows(owner.orgId)).toMatchObject([{ key: 'OFFW-1', status: 'todo' }]);
    expect((await undoRow(undoId)).undone_at).not.toBeNull();
  });

  it('refuses to confirm a new preview with writes off', async () => {
    const owner = await setup('confirm-off@example.com');
    const space = await makeSpace(owner, 'CONO');
    await addTicket(owner, space);
    const previewId = await propose(owner, [status('CONO-1', 'inprogress')]);
    await db.rows('UPDATE ai_settings SET writes_enabled = false WHERE org_id = $1', [owner.orgId]);
    const r = await confirm(owner, previewId);
    expect([r.status, code(r)]).toEqual([403, 'ai_writes_off']);
  });

  it('shares the hourly limit with confirming: the seventh confirm or undo is 429', async () => {
    const owner = await setup('undo-limit@example.com');
    const space = await makeSpace(owner, 'LIMI');
    for (let i = 0; i < 3; i++) await addTicket(owner, space);
    const made = [] as string[];
    for (const key of ['LIMI-1', 'LIMI-2', 'LIMI-3']) made.push((await act(owner, [status(key, 'inprogress')])).undoId);
    for (const id of made) expect((await undo(owner, id)).status).toBe(200);
    const over = await undo(owner, made[0]);
    expect([over.status, code(over)]).toEqual([429, 'ai_rate_limited']);
    expect(await audit(owner.orgId, 'ai.limited')).toMatchObject([{ detail: { kind: 'confirm' } }]);
  });
});
