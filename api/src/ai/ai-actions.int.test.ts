import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MetricsService } from '../observability/metrics.service';
import { ChangesService } from '../realtime/changes.service';
import { ADMIN_URL, ORIGIN, startRealDb, type RealDb } from '../testing/realDb';
import type { AiHttp } from './providers';

// Plainly not a real key, so secret scanners do not mistake it for one; the tests only check it never leaks.
const KEY = 'fake-provider-key-for-tests';
const ticket = { type: 'task', status: 'todo', priority: 'medium', rank: 1, description: 'PRIVATE DESCRIPTION', reporter: 'Test', reporterInitials: 'T', labels: [], subtasks: [], comments: [], activity: [], linkedIssues: [], watchers: [] };
const code = (r: { body: unknown }) => (r.body as { error?: { code: string } }).error?.code;
type Person = { orgId: string; userId: string; session: Record<string, string> };
type Change = Record<string, unknown>;

// Sentinels that must never reach an audit row or the metrics.
const TITLE = 'SENTINEL-TITLE-of-a-ticket';
const REPLY = 'SENTINEL-REPLY-from-model';
const NEW_TITLE = 'SENTINEL-PROPOSED-title';
const HOSTILE = '<img src=x onerror=alert(1)><script>alert(2)</script>';

/** The provider that answers in these tests: what it says next is set by the test, and it keeps what it was sent. */
const fakeProvider = () => {
  const sent: { body: string }[] = [];
  const state: { text: string; during?: () => Promise<unknown> } = { text: '' };
  const http: AiHttp = vi.fn(async (_url, init) => {
    sent.push({ body: String(init?.body) });
    await state.during?.();
    return new Response(JSON.stringify({ choices: [{ message: { content: state.text } }], usage: { prompt_tokens: 20, completion_tokens: 5 } }), { status: 200 });
  });
  return { http, sent, state, say: (changes: Change[]) => { state.text = JSON.stringify({ reply: REPLY, changes }); } };
};

describe.skipIf(!ADMIN_URL)('Viva previews and confirming them, on a real database', () => {
  const model = fakeProvider();
  let db: RealDb;
  beforeAll(async () => { db = await startRealDb({ aiHttp: model.http, env: { AI_PROVIDERS: 'openai', OPENAI_API_KEY: KEY, AI_PER_USER_PER_HOUR: '100', AI_CONFIRM_PER_USER_PER_HOUR: '4', AI_DEFAULT_MONTHLY_TOKEN_BUDGET: '1000000' } }); });
  afterAll(async () => { await db?.stop(); });

  const base = (orgId: string) => `/api/orgs/${orgId}`;
  const setup = async (email: string, writes = true) => {
    const owner = await db.signUp(email);
    await db.rows('INSERT INTO ai_settings (org_id, enabled, writes_enabled) VALUES ($1, true, $2)', [owner.orgId, writes]);
    return owner;
  };
  const makeSpace = async (owner: Person, key: string) =>
    ((await db.call('POST', `${base(owner.orgId)}/spaces`, { key, name: key, icon: 'rocket', color: '#336699' }, owner.session)).body as { id: number }).id;
  const addTicket = (owner: Person, spaceId: number, title = TITLE) => db.call('POST', `${base(owner.orgId)}/spaces/${spaceId}/tickets`, { ...ticket, title }, owner.session);
  const grant = (owner: Person, who: Person, spaceId: number, level: string) =>
    db.call('POST', `${base(owner.orgId)}/grants`, { subjectType: 'user', subjectId: who.userId, kind: 'space', objectId: String(spaceId), level }, owner.session);
  const message = (p: Person) => db.call('POST', `${base(p.orgId)}/ai/message`, { message: 'Please tidy up' }, p.session);
  const confirm = (p: Person, previewId: unknown, orgId = p.orgId) => db.call('POST', `${base(orgId)}/ai/confirm`, { previewId }, p.session);
  const propose = async (p: Person, changes: Change[]) => {
    model.say(changes);
    const r = await message(p);
    return (r.body as { preview?: { id: string } }).preview?.id ?? '';
  };
  const tickets = (orgId: string) => db.rows<{ key: string; status: string; title: string; version: number; subtasks: { title: string }[] | null; description: string | null }>(
    "SELECT key, status, title, version, doc->'subtasks' AS subtasks, doc->>'description' AS description FROM tickets WHERE org_id = $1 ORDER BY id", [orgId]);
  const preview = async (id: string) => (await db.rows<{ status: string; changes: unknown; base_versions: Record<string, number>; expires_at: Date; created_at: Date }>('SELECT status, changes, base_versions, expires_at, created_at FROM ai_previews WHERE id = $1', [id]))[0];
  const audit = (orgId: string, action: string) => db.rows<{ detail: Record<string, unknown>; outcome: string }>('SELECT detail, outcome FROM audit_log WHERE org_id = $1 AND action = $2 ORDER BY id', [orgId, action]);
  const status = (key: string, to: string): Change => ({ kind: 'set_status', ticket: key, status: to });
  const member = async (owner: Person, email: string, role: string, spaceId: number, level: string) => {
    const who = await db.addMember(owner, email, role);
    await grant(owner, who, spaceId, level);
    return who;
  };

  it('stores a pending preview for ten minutes, with the versions of the tickets it edits, and keeps no model prose', async () => {
    const owner = await setup('act-store@example.com');
    const space = await makeSpace(owner, 'STOR');
    await addTicket(owner, space);
    const changes = [status('STOR-1', 'inprogress'), { kind: 'create_ticket', spaceKey: 'STOR', type: 'task', title: NEW_TITLE, parentKey: 'STOR-1' }];
    model.say(changes);
    const r = await message(owner);
    const body = r.body as { reply: string; preview: { id: string; summary: string[]; changes: Change[]; expiresAt: string } };
    expect(body.preview.summary).toEqual(['Move STOR-1 to In Progress', `Create task '${NEW_TITLE}' in STOR under STOR-1`]);
    const row = await preview(body.preview.id);
    expect(row).toMatchObject({ status: 'pending', changes, base_versions: { 'STOR-1': 1 } });
    expect(row.expires_at.getTime() - row.created_at.getTime()).toBe(10 * 60_000);
    expect(new Date(body.preview.expiresAt).getTime()).toBe(row.expires_at.getTime());
    expect(JSON.stringify(row)).not.toContain(REPLY);
    expect(await audit(owner.orgId, 'ai.message')).toMatchObject([{ detail: { previewId: body.preview.id, kept: 2 } }]);
    expect(db.app.get(MetricsService).render()).toMatch(/ai_previews_total\{outcome="proposed"\} \d+/);
  });

  it('stores nothing while writes are off, for a Viewer, or when every change was dropped', async () => {
    const off = await setup('act-off@example.com', false);
    const offSpace = await makeSpace(off, 'OFFW');
    await addTicket(off, offSpace);
    expect(await propose(off, [status('OFFW-1', 'done')])).toBe('');
    const owner = await setup('act-none@example.com');
    const space = await makeSpace(owner, 'NONE');
    await addTicket(owner, space);
    const viewer = await member(owner, 'act-none-viewer@example.com', 'viewer', space, 'view');
    expect(await propose(viewer, [status('NONE-1', 'done')])).toBe('');
    expect(await propose(owner, [status('NONE-99', 'done')])).toBe('');
    expect(await db.rows('SELECT 1 FROM ai_previews WHERE org_id IN ($1, $2)', [off.orgId, owner.orgId])).toHaveLength(0);
  });

  it('applies a confirmed preview as the person: status moved, ticket created, subtasks added, each audited as Viva with the preview id and no text', async () => {
    const owner = await setup('act-apply@example.com');
    const space = await makeSpace(owner, 'APPL');
    await addTicket(owner, space);
    const id = await propose(owner, [status('APPL-1', 'inprogress'), { kind: 'create_ticket', spaceKey: 'APPL', type: 'bug', title: NEW_TITLE, parentKey: 'APPL-1' }, { kind: 'add_subtasks', ticket: 'APPL-1', titles: ['First', 'Second'] }]);
    const changes = db.app.get(ChangesService);
    const seen: string[][] = [];
    const publish = vi.spyOn(changes, 'publishMany').mockImplementation(async () => { seen.push((await tickets(owner.orgId)).map(t => `${t.key}:${t.status}`)); });
    try {
      const r = await confirm(owner, id);
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ previewId: id, applied: { changes: 3, created: [{ key: 'APPL-2' }], updated: [{ key: 'APPL-1', version: 3 }] } });
      expect(publish).toHaveBeenCalledTimes(1); // once, for the one space, and only after the commit
      expect(seen).toEqual([['APPL-1:inprogress', 'APPL-2:todo']]);
    } finally { publish.mockRestore(); }
    const all = await tickets(owner.orgId);
    expect(all.map(t => [t.key, t.status, t.title])).toEqual([['APPL-1', 'inprogress', TITLE], ['APPL-2', 'todo', NEW_TITLE]]);
    expect(all[0].subtasks?.map(s => s.title)).toEqual(['First', 'Second']);
    expect((await preview(id)).status).toBe('applied');
    const creates = await audit(owner.orgId, 'ticket.create');
    expect(creates[creates.length - 1].detail).toMatchObject({ via: 'viva', previewId: id, key: 'APPL-2' });
    expect((await audit(owner.orgId, 'ticket.update')).map(a => a.detail)).toMatchObject([{ via: 'viva', previewId: id }, { via: 'viva', previewId: id }]);
    expect(await audit(owner.orgId, 'ai.confirm')).toMatchObject([{ outcome: 'ok', detail: { previewId: id, changes: 3 } }]);
    const everything = JSON.stringify(await db.rows('SELECT action, detail FROM audit_log WHERE org_id = $1', [owner.orgId])) + db.app.get(MetricsService).render();
    for (const secret of [NEW_TITLE, TITLE, REPLY, 'First', 'PRIVATE DESCRIPTION']) expect(everything).not.toContain(secret);
    expect(db.app.get(MetricsService).render()).toMatch(/ai_previews_total\{outcome="confirmed"\} \d+/);
  });

  it('a manual edit leaves no via in its audit row', async () => {
    const owner = await setup('act-manual@example.com');
    const space = await makeSpace(owner, 'MANU');
    await addTicket(owner, space);
    await db.call('PATCH', `${base(owner.orgId)}/tickets/${(await db.rows<{ id: string }>('SELECT id FROM tickets WHERE org_id = $1', [owner.orgId]))[0].id}`, { version: 1, priority: 'high' }, owner.session);
    expect((await audit(owner.orgId, 'ticket.update'))[0].detail).not.toHaveProperty('via');
  });

  it('keeps hostile ticket text as the plain text it is, in the summary and in the stored tickets', async () => {
    const owner = await setup('act-hostile@example.com');
    const space = await makeSpace(owner, 'HOST');
    await addTicket(owner, space);
    model.say([{ kind: 'create_ticket', spaceKey: 'HOST', type: 'task', title: HOSTILE }, { kind: 'add_subtasks', ticket: 'HOST-1', titles: [HOSTILE] }]);
    const shown = (await message(owner)).body as { preview: { id: string; summary: string[] } };
    expect(shown.preview.summary).toEqual([`Create task '${HOSTILE}' in HOST`, `Add 1 subtask to HOST-1: '${HOSTILE}'`]);
    expect((await confirm(owner, shown.preview.id)).status).toBe(200);
    const all = await tickets(owner.orgId);
    expect(all[1].title).toBe(HOSTILE);
    expect(all[0].subtasks?.[0].title).toBe(HOSTILE);
    expect(all[1].description).toBe('');
  });

  it('refuses a preview that is not the caller\'s: another person or another organisation gets 404 and the preview is untouched', async () => {
    const a = await setup('act-tenant-a@example.com');
    const b = await setup('act-tenant-b@example.com');
    const space = await makeSpace(a, 'TENA');
    await addTicket(a, space);
    const colleague = await member(a, 'act-tenant-colleague@example.com', 'member', space, 'edit');
    const id = await propose(a, [status('TENA-1', 'inprogress')]);
    for (const [who, org] of [[colleague, a.orgId], [b, b.orgId], [b, a.orgId]] as const) expect((await confirm(who, id, org)).status).toBe(404);
    expect((await confirm(a, '00000000-0000-4000-8000-000000000000')).status).toBe(404);
    expect((await preview(id)).status).toBe('pending');
    expect((await tickets(a.orgId))[0].status).toBe('todo');
    expect((await confirm(a, id)).status).toBe(200);
  });

  it('refuses a preview after its ten minutes, marks it expired and applies nothing', async () => {
    const owner = await setup('act-expiry@example.com');
    const space = await makeSpace(owner, 'EXPI');
    await addTicket(owner, space);
    const id = await propose(owner, [status('EXPI-1', 'inprogress')]);
    await db.rows("UPDATE ai_previews SET expires_at = now() - interval '1 second' WHERE id = $1", [id]);
    const late = await confirm(owner, id);
    expect([late.status, code(late)]).toEqual([410, 'ai_preview_expired']);
    expect((await preview(id)).status).toBe('expired');
    expect((await tickets(owner.orgId))[0].status).toBe('todo');
    expect((await confirm(owner, id)).status).toBe(410);
    expect(await audit(owner.orgId, 'ai.confirm')).toMatchObject([{ outcome: 'denied', detail: { reason: 'expired' } }, { outcome: 'denied', detail: { reason: 'expired' } }]);
    expect(db.app.get(MetricsService).render()).toMatch(/ai_previews_total\{outcome="expired"\} \d+/);
  });

  it('applies a preview once: confirming again is 409, and two confirms at the same time give exactly one 200', async () => {
    const owner = await setup('act-once@example.com');
    const space = await makeSpace(owner, 'ONCE');
    await addTicket(owner, space);
    const id = await propose(owner, [status('ONCE-1', 'inprogress'), { kind: 'create_ticket', spaceKey: 'ONCE', type: 'task', title: 'Only once' }]);
    const both = await Promise.all([confirm(owner, id), confirm(owner, id)]);
    expect(both.map(r => r.status).sort()).toEqual([200, 409]);
    expect((await tickets(owner.orgId)).map(t => t.key)).toEqual(['ONCE-1', 'ONCE-2']);
    expect((await tickets(owner.orgId))[0].version).toBe(2);
    const again = await confirm(owner, id);
    expect([again.status, code(again)]).toEqual([409, 'ai_preview_used']);
  });

  it('refuses the whole preview, naming the ticket, when a ticket changed after it was made, and applies none of it', async () => {
    const owner = await setup('act-stale@example.com');
    const space = await makeSpace(owner, 'STAL');
    await addTicket(owner, space);
    const id = await propose(owner, [{ kind: 'create_ticket', spaceKey: 'STAL', type: 'task', title: 'Not made' }, status('STAL-1', 'inprogress')]);
    const ticketId = (await db.rows<{ id: string }>('SELECT id FROM tickets WHERE org_id = $1', [owner.orgId]))[0].id;
    await db.call('PATCH', `${base(owner.orgId)}/tickets/${ticketId}`, { version: 1, priority: 'high' }, owner.session);
    const r = await confirm(owner, id);
    expect([r.status, code(r)]).toEqual([409, 'ai_preview_conflict']);
    expect((r.body as { error: { message: string } }).error.message).toContain('STAL-1'); // the keys, which are not ticket text
    expect((await tickets(owner.orgId)).map(t => [t.key, t.status])).toEqual([['STAL-1', 'todo']]);
    expect((await preview(id)).status).toBe('conflict');
    expect((await confirm(owner, id)).status).toBe(409);
    expect(await audit(owner.orgId, 'ai.confirm')).toMatchObject([{ outcome: 'denied', detail: { reason: 'conflict', tickets: 'STAL-1' } }, { outcome: 'denied' }]);
    expect(db.app.get(MetricsService).render()).toMatch(/ai_previews_total\{outcome="conflict"\} \d+/);
  });

  it('pins the version each ticket had when the model was shown it, so an edit while the model was thinking is a conflict at confirm', async () => {
    const owner = await setup('act-pin@example.com');
    const space = await makeSpace(owner, 'PINN');
    await addTicket(owner, space);
    const ticketId = (await db.rows<{ id: string }>('SELECT id FROM tickets WHERE org_id = $1', [owner.orgId]))[0].id;
    model.state.during = () => db.call('PATCH', `${base(owner.orgId)}/tickets/${ticketId}`, { version: 1, priority: 'high' }, owner.session);
    let id: string;
    try { id = await propose(owner, [status('PINN-1', 'inprogress')]); } finally { model.state.during = undefined; }
    expect((await preview(id)).base_versions).toEqual({ 'PINN-1': 1 });
    const r = await confirm(owner, id);
    expect([r.status, code(r)]).toEqual([409, 'ai_preview_conflict']);
    expect((await tickets(owner.orgId))[0]).toMatchObject({ status: 'todo' });
  });

  it('applies all or nothing: when a later change fails the rule, the earlier ones are not applied and the preview is spent', async () => {
    const owner = await setup('act-all@example.com');
    const space = await makeSpace(owner, 'ALLN');
    await addTicket(owner, space);
    const editor = await member(owner, 'act-all-editor@example.com', 'member', space, 'edit');
    const jump = await propose(editor, [{ kind: 'create_ticket', spaceKey: 'ALLN', type: 'task', title: 'Not kept' }, status('ALLN-1', 'done')]);
    const refused = await confirm(editor, jump);
    expect([refused.status, code(refused)]).toEqual([400, 'status_step']); // an editor moves one step at a time
    // A status the spaces do not have is dropped when Viva proposes, so this row stands for a preview made some other way.
    const [unknown] = await db.rows<{ id: string }>("INSERT INTO ai_previews (org_id, user_id, changes, base_versions, expires_at) VALUES ($1, $2, $3::jsonb, '{\"ALLN-1\": 1}', now() + interval '5 minutes') RETURNING id",
      [owner.orgId, editor.userId, JSON.stringify([{ kind: 'add_subtasks', ticket: 'ALLN-1', titles: ['Not kept'] }, status('ALLN-1', 'sideways')])]);
    expect((await confirm(editor, unknown.id)).status).toBe(400);
    const all = await tickets(owner.orgId);
    expect(all.map(t => [t.key, t.status, t.version])).toEqual([['ALLN-1', 'todo', 1]]);
    expect((await preview(jump)).status).toBe('cancelled');
    expect((await confirm(editor, jump)).status).toBe(409);
    expect((await audit(owner.orgId, 'ticket.create')).map(a => a.detail.key)).toEqual(['ALLN-1']);
  });

  it('checks access again on confirm: a Viewer or Guest with a preview row of their own is refused, and nothing is applied', async () => {
    const owner = await setup('act-access@example.com');
    const space = await makeSpace(owner, 'ACCE');
    await addTicket(owner, space);
    const viewer = await member(owner, 'act-access-viewer@example.com', 'viewer', space, 'edit'); // the role caps the grant at view
    const guest = await member(owner, 'act-access-guest@example.com', 'guest', space, 'view');
    for (const who of [viewer, guest]) {
      const made = await db.rows<{ id: string }>(
        "INSERT INTO ai_previews (org_id, user_id, changes, base_versions, expires_at) VALUES ($1, $2, $3::jsonb, '{\"ACCE-1\": 1}', now() + interval '5 minutes') RETURNING id",
        [owner.orgId, who.userId, JSON.stringify([status('ACCE-1', 'inprogress')])]);
      const r = await confirm(who, made[0].id);
      expect(r.status).toBe(403);
      expect((await tickets(owner.orgId))[0]).toMatchObject({ status: 'todo', version: 1 });
    }
  });

  it('refuses a tampered preview row whose changes are not valid, and a member who lost the space since the proposal', async () => {
    const owner = await setup('act-tamper@example.com');
    const space = await makeSpace(owner, 'TAMP');
    await addTicket(owner, space);
    const editor = await member(owner, 'act-tamper-editor@example.com', 'member', space, 'edit');
    const bad = await db.rows<{ id: string }>("INSERT INTO ai_previews (org_id, user_id, changes, base_versions, expires_at) VALUES ($1, $2, '[{\"kind\":\"delete_ticket\",\"ticket\":\"TAMP-1\"}]'::jsonb, '{}', now() + interval '5 minutes') RETURNING id", [owner.orgId, editor.userId]);
    expect((await confirm(editor, bad[0].id)).status).toBe(422);
    const id = await propose(editor, [status('TAMP-1', 'inprogress')]);
    await db.rows('DELETE FROM grants WHERE org_id = $1 AND subject_id = $2', [owner.orgId, editor.userId]);
    expect((await confirm(editor, id)).status).toBe(404);
    expect((await tickets(owner.orgId))[0].status).toBe('todo');
  });

  it('refuses to confirm once the organisation turned writes or Viva off after the preview was made, and leaves the preview pending', async () => {
    const owner = await setup('act-off-later@example.com');
    const space = await makeSpace(owner, 'LATE');
    await addTicket(owner, space);
    const id = await propose(owner, [status('LATE-1', 'inprogress')]);
    await db.rows('UPDATE ai_settings SET writes_enabled = false WHERE org_id = $1', [owner.orgId]);
    const noWrites = await confirm(owner, id);
    expect([noWrites.status, code(noWrites)]).toEqual([403, 'ai_writes_off']);
    await db.rows('UPDATE ai_settings SET writes_enabled = true, enabled = false WHERE org_id = $1', [owner.orgId]);
    const off = await confirm(owner, id);
    expect([off.status, code(off)]).toEqual([403, 'ai_off']);
    expect([(await preview(id)).status, (await tickets(owner.orgId))[0].status]).toEqual(['pending', 'todo']);
  });

  it('lets a person hold five pending previews and explains, with 200 and a code, that the sixth was not kept; an expired one does not count', async () => {
    const owner = await setup('act-five@example.com');
    const space = await makeSpace(owner, 'FIVE');
    await addTicket(owner, space);
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push(await propose(owner, [status('FIVE-1', 'inprogress')]));
    model.say([status('FIVE-1', 'inprogress')]);
    const sixth = await message(owner);
    expect(sixth.status).toBe(200);
    expect(sixth.body).toMatchObject({ reply: REPLY, notice: { code: 'ai_too_many_previews' } });
    expect(sixth.body).not.toHaveProperty('preview');
    expect(await db.rows("SELECT 1 FROM ai_previews WHERE org_id = $1 AND status = 'pending'", [owner.orgId])).toHaveLength(5);
    expect((await audit(owner.orgId, 'ai.message')).pop()).toMatchObject({ detail: { previewId: null, previewRefused: true } });
    await db.rows("UPDATE ai_previews SET expires_at = now() - interval '1 minute' WHERE id = $1", [ids[0]]);
    expect(await propose(owner, [status('FIVE-1', 'inprogress')])).not.toBe('');
    const other = await member(owner, 'act-five-other@example.com', 'member', space, 'edit');
    expect(await propose(other, [status('FIVE-1', 'inprogress')])).not.toBe(''); // the limit is per person
  });

  it('limits confirmations per person per hour with 429 ai_rate_limited, counted from the audit log, without applying the next one', async () => {
    const owner = await setup('act-limit@example.com');
    const space = await makeSpace(owner, 'LIMI');
    await addTicket(owner, space);
    for (let i = 0; i < 4; i++) expect((await confirm(owner, await propose(owner, [{ kind: 'create_ticket', spaceKey: 'LIMI', type: 'task', title: `Made ${i}` }]))).status).toBe(200);
    const last = await propose(owner, [{ kind: 'create_ticket', spaceKey: 'LIMI', type: 'task', title: 'Not made' }]);
    const limited = await confirm(owner, last);
    expect([limited.status, code(limited)]).toEqual([429, 'ai_rate_limited']);
    expect((await tickets(owner.orgId)).map(t => t.title)).not.toContain('Not made');
    expect((await preview(last)).status).toBe('pending');
    expect(await audit(owner.orgId, 'ai.limited')).toMatchObject([{ detail: { kind: 'confirm' } }]);
  });

  it('refuses a bad body, no session and a forged origin, and a preview in a Viva that is off, without touching anything', async () => {
    const owner = await setup('act-guard@example.com');
    for (const body of [{}, { previewId: 'not-a-uuid' }, { previewId: '00000000-0000-4000-8000-000000000000', extra: 1 }, { previewId: 5 }]) {
      expect((await db.call('POST', `${base(owner.orgId)}/ai/confirm`, body, owner.session)).status, JSON.stringify(body)).toBe(400);
    }
    const path = `${base(owner.orgId)}/ai/confirm`;
    const body = { previewId: '00000000-0000-4000-8000-000000000000' };
    expect((await db.call('POST', path, body)).status).toBe(401);
    expect(ORIGIN).not.toBe('https://evil.example');
    expect((await db.call('POST', path, body, { ...owner.session, Origin: 'https://evil.example' })).status).toBe(403);
    const fresh = await db.signUp('act-guard-off@example.com');
    const off = await confirm(fresh, '00000000-0000-4000-8000-000000000000');
    expect([off.status, code(off)]).toEqual([403, 'ai_off']);
  });

  it('gives a message the larger output cap and a question the smaller one', async () => {
    const owner = await setup('act-cap@example.com');
    await makeSpace(owner, 'CAPS');
    model.sent.length = 0;
    model.say([]);
    await message(owner);
    await db.call('POST', `${base(owner.orgId)}/ai/ask`, { question: 'hi' }, owner.session);
    expect(model.sent.map(s => (JSON.parse(s.body) as { max_completion_tokens: number }).max_completion_tokens)).toEqual([2048, 1024]);
  });
});
