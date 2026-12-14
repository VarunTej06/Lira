import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MetricsService } from '../observability/metrics.service';
import { ADMIN_URL, ORIGIN, startRealDb, type RealDb } from '../testing/realDb';
import { NOT_CLEAR } from './ai-message.service';
import type { AiHttp } from './providers';

// Plainly not a real key, so secret scanners do not mistake it for one; the tests only check it never leaks.
const KEY = 'fake-provider-key-for-tests';
const ticket = { type: 'task', status: 'todo', priority: 'medium', rank: 1, description: 'PRIVATE DESCRIPTION', reporter: 'Test', reporterInitials: 'T', labels: [], subtasks: [], comments: [], activity: [], linkedIssues: [], watchers: [] };
const code = (r: { body: unknown }) => (r.body as { error?: { code: string } }).error?.code;
type Person = { orgId: string; userId: string; session: Record<string, string> };

// Sentinels that must never reach an audit row, a log line or the metrics.
const QUESTION = 'SENTINEL-QUESTION-text';
const TITLE = 'SENTINEL-TITLE-of-a-ticket';
const REPLY = 'SENTINEL-REPLY-from-model';
const NEW_TITLE = 'SENTINEL-PROPOSED-title';

/** The provider that answers in these tests: what it says next is set by the test, and it keeps what it was sent. */
const fakeProvider = () => {
  const sent: { url: string; body: string }[] = [];
  const state = { text: '', status: 200 };
  const http: AiHttp = vi.fn(async (url, init) => {
    sent.push({ url, body: String(init?.body) });
    if (state.status !== 200) return new Response(`bad key ${KEY}`, { status: state.status });
    return new Response(JSON.stringify({ choices: [{ message: { content: state.text } }], usage: { prompt_tokens: 20, completion_tokens: 5 } }), { status: 200 });
  });
  const system = (i = 0) => (JSON.parse(sent[i].body) as { messages: { content: string }[] }).messages[0].content;
  return { http, sent, state, system, say: (value: unknown) => { state.text = typeof value === 'string' ? value : JSON.stringify(value); } };
};

describe.skipIf(!ADMIN_URL)('Viva proposing changes on the server, on a real database', () => {
  const model = fakeProvider();
  let db: RealDb;
  beforeAll(async () => { db = await startRealDb({ aiHttp: model.http, env: { AI_PROVIDERS: 'openai', OPENAI_API_KEY: KEY, AI_PER_USER_PER_HOUR: '6', AI_DEFAULT_MONTHLY_TOKEN_BUDGET: '1000' } }); });
  afterAll(async () => { await db?.stop(); });

  const path = (orgId: string, rest = 'message') => `/api/orgs/${orgId}/ai/${rest}`;
  const message = (p: Person, body: unknown = { message: 'What should we do?' }) => db.call('POST', path(p.orgId), body, p.session);
  const setup = async (email: string, writes = true) => {
    const owner = await db.signUp(email);
    await db.rows('INSERT INTO ai_settings (org_id, enabled, writes_enabled) VALUES ($1, true, $2)', [owner.orgId, writes]);
    return owner;
  };
  const makeSpace = async (owner: Person, key: string) =>
    ((await db.call('POST', `/api/orgs/${owner.orgId}/spaces`, { key, name: key, icon: 'rocket', color: '#336699' }, owner.session)).body as { id: number }).id;
  const addTicket = (owner: Person, spaceId: number, title: string) => db.call('POST', `/api/orgs/${owner.orgId}/spaces/${spaceId}/tickets`, { ...ticket, title }, owner.session);
  const grant = (owner: Person, who: Person, spaceId: number, level: string) =>
    db.call('POST', `/api/orgs/${owner.orgId}/grants`, { subjectType: 'user', subjectId: who.userId, kind: 'space', objectId: String(spaceId), level }, owner.session);
  const audit = (orgId: string, action: string) => db.rows<{ detail: Record<string, unknown>; outcome: string; actor: string }>('SELECT detail, outcome, actor FROM audit_log WHERE org_id = $1 AND action = $2 ORDER BY id', [orgId, action]);
  const proposalOf = (r: { body: unknown }) => {
    const preview = (r.body as { preview?: { changes: unknown[]; dropped: { index: number; reason: string }[] } }).preview;
    return preview && { changes: preview.changes, dropped: preview.dropped };
  };

  it('answers with words only, in the read-only mode, while writes are off for the organisation', async () => {
    const owner = await setup('msg-off@example.com', false);
    const space = await makeSpace(owner, 'WOFF');
    await addTicket(owner, space, TITLE);
    model.sent.length = 0;
    model.say({ reply: REPLY, changes: [{ kind: 'set_status', ticket: 'WOFF-1', status: 'done' }] });
    const r = await message(owner);
    expect(r.status).toBe(200);
    expect(Object.keys(r.body as object)).toEqual(['reply']);
    expect(model.system()).toMatch(/cannot create, change or delete/);
    expect(model.system()).not.toMatch(/PROPOSE/);
    expect(await audit(owner.orgId, 'ai.message')).toMatchObject([{ detail: { proposing: false, proposed: 0, kept: 0, dropped: 0 } }]);
  });

  it('proposes changes for a space the person may edit, checked against the tickets the model was shown', async () => {
    const owner = await setup('msg-edit@example.com');
    const space = await makeSpace(owner, 'EDIT');
    await addTicket(owner, space, TITLE);
    model.sent.length = 0;
    const changes = [
      { kind: 'set_status', ticket: 'EDIT-1', status: 'inprogress' },
      { kind: 'create_ticket', spaceKey: 'EDIT', type: 'bug', title: NEW_TITLE },
      { kind: 'add_subtasks', ticket: 'EDIT-1', titles: ['First', 'Second'] },
      { kind: 'set_status', ticket: 'EDIT-77', status: 'done' },
    ];
    model.say({ reply: REPLY, changes });
    const r = await message(owner, { message: QUESTION, spaceId: space });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ reply: REPLY, preview: {
      id: expect.any(String), changes: changes.slice(0, 3), dropped: [{ index: 3, reason: 'unknown_ticket' }], expiresAt: expect.any(String),
      summary: ['Move EDIT-1 to In Progress', `Create bug '${NEW_TITLE}' in EDIT`, "Add 2 subtasks to EDIT-1: 'First', 'Second'"],
    } });
    expect(model.system()).toMatch(/only PROPOSE/);
    const user = (JSON.parse(model.sent[0].body) as { messages: { content: string }[] }).messages[1].content;
    expect(user).toContain('Space keys you may propose changes in: ["EDIT"]');
    expect(user).not.toMatch(/version|"id"/);
    expect(await db.rows('SELECT 1 FROM tickets WHERE org_id = $1', [owner.orgId])).toHaveLength(1); // nothing was applied
  });

  it('drops a status the spaces do not have, with the reason unknown_status, and keeps the rest', async () => {
    const owner = await setup('msg-unknown-status@example.com');
    const space = await makeSpace(owner, 'UNST');
    await addTicket(owner, space, TITLE);
    const good = { kind: 'set_status', ticket: 'UNST-1', status: 'done' };
    model.say({ reply: REPLY, changes: [{ kind: 'set_status', ticket: 'UNST-1', status: 'sideways' }, good] });
    const r = await message(owner, { message: QUESTION, spaceId: space });
    expect(r.body).toMatchObject({ preview: { changes: [good], dropped: [{ index: 0, reason: 'unknown_status' }] } });
    model.say({ reply: REPLY, changes: [{ kind: 'set_status', ticket: 'UNST-1', status: 'Finished' }] });
    expect((await message(owner, { message: QUESTION, spaceId: space })).body).toEqual({ reply: REPLY, dropped: [{ index: 0, reason: 'unknown_status' }] });
  });

  it('gives a Viewer the words only, with no proposal, even when the model proposes one', async () => {
    const owner = await setup('msg-viewer@example.com');
    const space = await makeSpace(owner, 'VIEW');
    await addTicket(owner, space, TITLE);
    const viewer = await db.addMember(owner, 'msg-viewer-person@example.com', 'viewer');
    await grant(owner, viewer, space, 'view');
    model.sent.length = 0;
    model.say('VIEW-1 is open.');
    const r = await message(viewer);
    expect(r.body).toEqual({ reply: 'VIEW-1 is open.' });
    expect(model.system()).not.toMatch(/PROPOSE/);
  });

  it('drops a change in a space the member may only view, with the reason read_only, and keeps one in a space they may edit', async () => {
    const owner = await setup('msg-mixed@example.com');
    const read = await makeSpace(owner, 'RDON');
    const write = await makeSpace(owner, 'WRIT');
    await addTicket(owner, read, TITLE);
    await addTicket(owner, write, TITLE);
    const member = await db.addMember(owner, 'msg-mixed-member@example.com', 'member');
    await grant(owner, member, read, 'view');
    await grant(owner, member, write, 'edit');
    model.sent.length = 0;
    model.say({ reply: REPLY, changes: [{ kind: 'set_status', ticket: 'RDON-1', status: 'done' }, { kind: 'create_ticket', spaceKey: 'RDON', type: 'task', title: NEW_TITLE }, { kind: 'set_status', ticket: 'WRIT-1', status: 'done' }] });
    const r = await message(member);
    expect(proposalOf(r)).toEqual({ changes: [{ kind: 'set_status', ticket: 'WRIT-1', status: 'done' }], dropped: [{ index: 0, reason: 'read_only' }, { index: 1, reason: 'read_only' }] });
    const user = (JSON.parse(model.sent[0].body) as { messages: { content: string }[] }).messages[1].content;
    expect(user).toContain('read-only, never propose changes in them: ["RDON"]');
  });

  it('drops keys of another organisation, and never shows its tickets to the model', async () => {
    const a = await setup('msg-tenant-a@example.com');
    const b = await setup('msg-tenant-b@example.com');
    const spaceA = await makeSpace(a, 'TENA');
    const spaceB = await makeSpace(b, 'TENB');
    await addTicket(a, spaceA, TITLE);
    await addTicket(b, spaceB, 'Tenant B secret');
    model.sent.length = 0;
    model.say({ reply: REPLY, changes: [{ kind: 'set_status', ticket: 'TENB-1', status: 'done' }, { kind: 'create_ticket', spaceKey: 'TENB', type: 'task', title: NEW_TITLE }, { kind: 'set_status', ticket: 'TENA-1', status: 'done' }] });
    const r = await message(a);
    expect(proposalOf(r)).toEqual({ changes: [{ kind: 'set_status', ticket: 'TENA-1', status: 'done' }], dropped: [{ index: 0, reason: 'unknown_ticket' }, { index: 1, reason: 'unknown_space' }] });
    expect(model.sent[0].body).not.toContain('Tenant B secret');
    expect((await message(b, { message: 'hi', spaceId: spaceA })).status).toBe(404);
    expect((await db.call('POST', path(a.orgId), { message: 'hi' }, b.session)).status).toBe(404);
  });

  it('gives a plain answer and an audit row with only the reason when the output is invalid, and keeps no model text', async () => {
    const owner = await setup('msg-reject@example.com');
    const space = await makeSpace(owner, 'REJ');
    await addTicket(owner, space, TITLE);
    const bad: [string, string][] = [
      ['schema', JSON.stringify({ reply: REPLY, changes: [{ kind: 'delete_ticket', ticket: 'REJ-1' }] })],
      ['schema', JSON.stringify({ reply: REPLY, extra: NEW_TITLE })],
      ['not_json', `{"reply": "${REPLY}", "changes": [`],
    ];
    for (const [, text] of bad) {
      model.say(text);
      const r = await message(owner, { message: QUESTION });
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ reply: NOT_CLEAR });
    }
    const rows = await audit(owner.orgId, 'ai.preview.reject');
    expect(rows.map(x => x.detail)).toEqual(bad.map(([reason]) => ({ reason })));
    expect(rows.every(x => x.outcome === 'denied' && x.actor === owner.userId)).toBe(true);
    const metrics = db.app.get(MetricsService).render();
    expect(metrics).toMatch(/ai_output_rejected_total\{reason="schema"\} 2/);
    expect(metrics).toMatch(/ai_output_rejected_total\{reason="not_json"\} 1/);
    expect(JSON.stringify(rows)).not.toContain('SENTINEL');
  });

  it('treats a model answer that is plain prose as the reply, with no changes and no rejection', async () => {
    const owner = await setup('msg-prose@example.com');
    await makeSpace(owner, 'PROSE');
    model.say('Nothing is open right now.');
    const r = await message(owner);
    expect(r.body).toEqual({ reply: 'Nothing is open right now.' });
    expect(await audit(owner.orgId, 'ai.preview.reject')).toHaveLength(0);
  });

  it('counts questions and messages together toward the hourly limit, and pauses only that person', async () => {
    const owner = await setup('msg-limit@example.com');
    const other = await db.addMember(owner, 'msg-limit-other@example.com', 'member');
    model.say('ok');
    const ask = (p: Person) => db.call('POST', path(p.orgId, 'ask'), { question: 'again' }, p.session);
    for (let i = 0; i < 3; i++) expect((await ask(owner)).status).toBe(200);
    for (let i = 0; i < 3; i++) expect((await message(owner)).status).toBe(200);
    const limited = await message(owner);
    expect(limited.status).toBe(429);
    expect(code(limited)).toBe('ai_rate_limited');
    expect((await ask(owner)).status).toBe(429);
    expect((await message(other)).status).toBe(200);
    expect(await audit(owner.orgId, 'ai.limited')).toHaveLength(2);
  });

  it('refuses with 429 once the monthly token budget is passed, without calling the model, and audits it as a message', async () => {
    const owner = await setup('msg-budget@example.com');
    await db.rows('UPDATE ai_settings SET monthly_token_budget = 30 WHERE org_id = $1', [owner.orgId]);
    model.say('ok');
    expect((await message(owner)).status).toBe(200);
    expect((await message(owner)).status).toBe(200);
    model.sent.length = 0;
    const refused = await message(owner);
    expect(refused.status).toBe(429);
    expect(code(refused)).toBe('ai_budget_reached');
    expect(model.sent).toHaveLength(0);
    expect(await audit(owner.orgId, 'ai.budget')).toMatchObject([{ detail: { budget: 30, kind: 'message' }, outcome: 'denied' }]);
  });

  it('answers 403 ai_off while Viva is off, 401 with no session, and 403 from a forged origin, calling no model', async () => {
    const owner = await db.signUp('msg-guard@example.com');
    model.sent.length = 0;
    const off = await message(owner);
    expect(off.status).toBe(403);
    expect(code(off)).toBe('ai_off');
    expect((await db.call('POST', path(owner.orgId), { message: 'hi' })).status).toBe(401);
    expect(ORIGIN).not.toBe('https://evil.example');
    expect((await db.call('POST', path(owner.orgId), { message: 'hi' }, { ...owner.session, Origin: 'https://evil.example' })).status).toBe(403);
    expect(model.sent).toHaveLength(0);
  });

  it('refuses an unknown field, an empty or long message, and a provider that is not allowed, calling no model', async () => {
    const owner = await setup('msg-bad@example.com');
    model.sent.length = 0;
    expect((await message(owner, { message: 'hi', question: 'x' })).status).toBe(400);
    expect((await message(owner, { message: 'hi', model: 'gpt-5' })).status).toBe(400);
    expect((await message(owner, { message: '   ' })).status).toBe(400);
    expect((await message(owner, { message: 'x'.repeat(2001) })).status).toBe(400);
    expect((await message(owner, { message: 'hi', spaceId: 'one' })).status).toBe(400);
    const notAllowed = await message(owner, { message: 'hi', provider: 'gemini' });
    expect(notAllowed.status).toBe(400);
    expect(model.sent).toHaveLength(0);
  });

  it('says the model could not answer when the provider fails, without its text or the key, and records the failure', async () => {
    const owner = await setup('msg-down@example.com');
    model.state.status = 500;
    try {
      const r = await message(owner);
      expect(r.status).toBe(502);
      expect(code(r)).toBe('ai_unavailable');
      expect(JSON.stringify(r.body)).not.toContain(KEY);
      expect(JSON.stringify(r.body)).not.toContain('bad key');
      expect((await audit(owner.orgId, 'ai.message')).map(x => x.outcome)).toEqual(['error']);
    } finally { model.state.status = 200; }
  });

  it('writes audit rows with provider, model, token counts and counts of changes, and never the question, reply, titles or ticket text', async () => {
    const owner = await setup('msg-audit@example.com');
    const space = await makeSpace(owner, 'AUDT');
    await addTicket(owner, space, TITLE);
    model.say({ reply: REPLY, changes: [{ kind: 'create_ticket', spaceKey: 'AUDT', type: 'task', title: NEW_TITLE }, { kind: 'set_status', ticket: 'NOPE-1', status: 'done' }] });
    await message(owner, { message: QUESTION, spaceId: space });
    const rows = await audit(owner.orgId, 'ai.message');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ outcome: 'ok', actor: owner.userId, detail: { provider: 'openai', model: 'gpt-4o-mini', inputTokens: 20, outputTokens: 5, tickets: 1, spaceId: space, proposed: 2, kept: 1, dropped: 1 } });
    const everything = JSON.stringify(await db.rows('SELECT action, detail FROM audit_log WHERE org_id = $1', [owner.orgId])) + db.app.get(MetricsService).render();
    for (const secret of [QUESTION, TITLE, REPLY, NEW_TITLE, KEY, 'PRIVATE DESCRIPTION']) expect(everything).not.toContain(secret);
  });

  it('records the message request, its duration and its tokens as metrics', async () => {
    const owner = await setup('msg-metrics@example.com');
    model.say('ok');
    await message(owner);
    const text = db.app.get(MetricsService).render();
    expect(text).toMatch(/ai_requests_total\{provider="openai",outcome="ok",kind="message"\} \d+/);
    expect(text).toMatch(/ai_request_duration_seconds_count\{provider="openai",outcome="ok"\} \d+/);
    expect(text).toMatch(/ai_tokens_total\{provider="openai",direction="output"\} \d+/);
  });
});
