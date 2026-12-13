import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MetricsService } from '../observability/metrics.service';
import { ADMIN_URL, ORIGIN, startRealDb, type RealDb } from '../testing/realDb';
import type { AiHttp } from './providers';

// Plainly not a real key, so secret scanners do not mistake it for one; the tests only check it never leaks.
const KEY = 'fake-provider-key-for-tests';
const DEFAULT_BUDGET = 1000;
const code = (r: { body: unknown }) => (r.body as { error?: { code: string } }).error?.code;
type Person = { orgId: string; userId: string; session: Record<string, string> };

/** Answers like OpenAI or Anthropic depending on the address, always with 20 tokens in and 5 out. */
const fakeProvider = () => {
  const sent: { url: string; body: string }[] = [];
  const http: AiHttp = vi.fn(async (url, init) => {
    sent.push({ url, body: String(init?.body) });
    const body = url.includes('anthropic')
      ? { content: [{ type: 'text', text: 'Two tickets are open.' }], usage: { input_tokens: 20, output_tokens: 5 } }
      : { choices: [{ message: { content: 'Two tickets are open.' } }], usage: { prompt_tokens: 20, completion_tokens: 5 } };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  return { http, sent };
};

describe.skipIf(!ADMIN_URL)('the AI settings, the off switch and the cost guard, on a real database', () => {
  const provider = fakeProvider();
  let db: RealDb;
  beforeAll(async () => {
    db = await startRealDb({ aiHttp: provider.http, env: { AI_PROVIDERS: 'openai,anthropic', OPENAI_API_KEY: KEY, ANTHROPIC_API_KEY: KEY, AI_DEFAULT_MONTHLY_TOKEN_BUDGET: String(DEFAULT_BUDGET) } });
  });
  afterAll(async () => { await db?.stop(); });

  const settings = (orgId: string) => `/api/orgs/${orgId}/ai/settings`;
  const put = (p: Person, body: unknown, org = p.orgId) => db.call('PUT', settings(org), body, p.session);
  const get = (p: Person, org = p.orgId) => db.call('GET', settings(org), undefined, p.session);
  const ask = (p: Person, body: unknown = { question: 'What is open?' }) => db.call('POST', `/api/orgs/${p.orgId}/ai/ask`, body, p.session);
  const team = async (email: string) => {
    const owner = await db.signUp(email);
    return { owner, admin: await db.addMember(owner, `admin-${email}`, 'admin'), member: await db.addMember(owner, `member-${email}`, 'member'), viewer: await db.addMember(owner, `viewer-${email}`, 'viewer') };
  };
  const auditFor = (orgId: string, action: string) => db.rows<{ detail: Record<string, unknown>; actor: string; outcome: string }>('SELECT detail, actor, outcome FROM audit_log WHERE org_id = $1 AND action = $2 ORDER BY id', [orgId, action]);

  it('starts with Viva off and writes off, and shows what the server offers, never a key', async () => {
    const { owner } = await team('set-default@example.com');
    const r = await get(owner);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      enabled: false, writesEnabled: false, provider: null, model: null, monthlyTokenBudget: null, defaultMonthlyTokenBudget: DEFAULT_BUDGET,
      platform: { configured: true, providers: [{ id: 'openai', model: 'gpt-4o-mini' }, { id: 'anthropic', model: 'claude-sonnet-5-5' }] },
    });
    expect(JSON.stringify(r.body)).not.toContain(KEY);
  });

  it('lets an Owner and an Admin read and change them, and keeps what was not sent', async () => {
    const { owner, admin } = await team('set-write@example.com');
    const first = await put(owner, { enabled: true, provider: 'anthropic', model: 'claude-test-model' });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ enabled: true, writesEnabled: false, provider: 'anthropic', model: 'claude-test-model' });
    expect((await put(admin, { writesEnabled: true })).status).toBe(200);
    expect((await get(admin)).body).toMatchObject({ enabled: true, writesEnabled: true, provider: 'anthropic', model: 'claude-test-model' });
    const [row] = await db.rows<{ updated_by: string }>('SELECT updated_by FROM ai_settings WHERE org_id = $1', [owner.orgId]);
    expect(row.updated_by).toBe(admin.userId);
  });

  it('drops the old provider model when only the provider is changed, and keeps a model sent with it', async () => {
    const { owner } = await team('set-model-reset@example.com');
    await put(owner, { enabled: true, provider: 'openai', model: 'gpt-old' });
    const moved = await put(owner, { provider: 'anthropic' });
    expect(moved.body).toMatchObject({ provider: 'anthropic', model: null });
    expect((await get(owner)).body).toMatchObject({ provider: 'anthropic', model: null });
    expect((await auditFor(owner.orgId, 'ai.settings.update')).map(r => r.detail)).toEqual([{ fields: 'enabled,provider,model' }, { fields: 'provider,model' }]);
    expect((await put(owner, { provider: 'openai', model: 'gpt-new' })).body).toMatchObject({ provider: 'openai', model: 'gpt-new' });
  });

  it('keeps both changes when two admins save different fields at the same moment', async () => {
    for (const round of [1, 2, 3]) {
      const { owner, admin } = await team(`set-race-${round}@example.com`);
      const [a, b, c] = await Promise.all([put(owner, { enabled: true }), put(admin, { writesEnabled: true }), put(owner, { monthlyTokenBudget: 500 })]);
      expect([a.status, b.status, c.status]).toEqual([200, 200, 200]);
      expect((await get(owner)).body).toMatchObject({ enabled: true, writesEnabled: true, monthlyTokenBudget: 500 });
    }
  });

  it('refuses a Member and a Viewer, to read and to change, and changes nothing', async () => {
    const { owner, member, viewer } = await team('set-roles@example.com');
    for (const person of [member, viewer]) {
      expect((await get(person)).status).toBe(403);
      expect((await put(person, { enabled: true })).status).toBe(403);
    }
    expect((await get(owner)).body).toMatchObject({ enabled: false });
    expect(await db.rows('SELECT 1 FROM ai_settings WHERE org_id = $1', [owner.orgId])).toHaveLength(0);
  });

  it('keeps one organisation out of another: its settings are not found, and cannot be read or changed', async () => {
    const a = await db.signUp('set-tenant-a@example.com');
    const b = await db.signUp('set-tenant-b@example.com');
    await put(a, { enabled: true });
    expect((await get(b, a.orgId)).status).toBe(404);
    expect((await put(b, { enabled: false }, a.orgId)).status).toBe(404);
    expect((await get(a)).body).toMatchObject({ enabled: true });
    expect((await get(b)).body).toMatchObject({ enabled: false });
  });

  it('rejects an unknown field, an empty body, a provider that is not allowed or unknown, a bad model name, and a model with no provider', async () => {
    const { owner } = await team('set-bad@example.com');
    expect((await put(owner, { enabled: true, apiKey: 'x' })).status).toBe(400);
    expect((await put(owner, {})).status).toBe(400);
    expect((await put(owner, { provider: 'llama' })).status).toBe(400);
    const notAllowed = await put(owner, { provider: 'gemini' });
    expect(notAllowed.status).toBe(400);
    expect(code(notAllowed)).toBe('provider_not_allowed');
    expect((await put(owner, { provider: 'openai', model: 'a/../b' })).status).toBe(400);
    expect((await put(owner, { provider: 'openai', model: 'x'.repeat(65) })).status).toBe(400);
    expect((await put(owner, { enabled: 'yes' })).status).toBe(400);
    const orphan = await put(owner, { model: 'gpt-4o' });
    expect(code(orphan)).toBe('model_needs_provider');
    expect(await db.rows('SELECT 1 FROM ai_settings WHERE org_id = $1', [owner.orgId])).toHaveLength(0);
  });

  it('needs a session and the headers of the app: no session is 401, a forged origin is 403', async () => {
    const { owner } = await team('set-guard@example.com');
    expect((await db.call('GET', settings(owner.orgId))).status).toBe(401);
    expect((await db.call('PUT', settings(owner.orgId), { enabled: true })).status).toBe(401);
    expect(ORIGIN).not.toBe('https://evil.example');
    expect((await db.call('PUT', settings(owner.orgId), { enabled: true }, { ...owner.session, Origin: 'https://evil.example' })).status).toBe(403);
    expect((await get(owner)).body).toMatchObject({ enabled: false });
  });

  it('audits each change with the names of the fields only, and nothing for a change that changes nothing', async () => {
    const { owner } = await team('set-audit@example.com');
    await put(owner, { enabled: true, provider: 'openai', model: 'private-model-name' });
    await put(owner, { enabled: true });
    await put(owner, { monthlyTokenBudget: 500 });
    const rows = await auditFor(owner.orgId, 'ai.settings.update');
    expect(rows.map(r => r.detail)).toEqual([{ fields: 'enabled,provider,model' }, { fields: 'monthlyTokenBudget' }]);
    expect(rows.every(r => r.actor === owner.userId && r.outcome === 'ok')).toBe(true);
    expect(JSON.stringify(rows)).not.toContain('private-model-name');
  });

  it('refuses ask and the provider list while Viva is off, without calling a model, and works once it is on', async () => {
    const { owner, member } = await team('set-off@example.com');
    provider.sent.length = 0;
    const off = await ask(member);
    expect(off.status).toBe(403);
    expect(code(off)).toBe('ai_off');
    expect(code(await db.call('GET', `/api/orgs/${owner.orgId}/ai/providers`, undefined, member.session))).toBe('ai_off');
    expect(provider.sent).toHaveLength(0);
    await put(owner, { enabled: true });
    expect((await ask(member)).status).toBe(200);
    expect((await db.call('GET', `/api/orgs/${owner.orgId}/ai/providers`, undefined, member.session)).status).toBe(200);
  });

  it('uses the provider and model the organisation chose, lists only that one, and refuses another', async () => {
    const { owner } = await team('set-choice@example.com');
    await put(owner, { enabled: true, provider: 'anthropic', model: 'claude-test-model' });
    provider.sent.length = 0;
    const r = await ask(owner);
    expect(r.body).toEqual({ answer: 'Two tickets are open.', provider: 'anthropic', model: 'claude-test-model' });
    expect(provider.sent[0].url).toBe('https://api.anthropic.com/v1/messages');
    expect(JSON.parse(provider.sent[0].body)).toMatchObject({ model: 'claude-test-model' });
    expect((await db.call('GET', `/api/orgs/${owner.orgId}/ai/providers`, undefined, owner.session)).body).toEqual([{ id: 'anthropic', model: 'claude-test-model' }]);
    const other = await ask(owner, { question: 'hi', provider: 'openai' });
    expect(other.status).toBe(400);
    expect(code(other)).toBe('provider_not_allowed');
  });

  it('counts tokens each month and refuses with 429 once the budget is passed, for that organisation only', async () => {
    const a = await db.signUp('set-budget-a@example.com');
    const b = await db.signUp('set-budget-b@example.com');
    await put(a, { enabled: true, monthlyTokenBudget: 30 });
    await put(b, { enabled: true, monthlyTokenBudget: 30 });
    provider.sent.length = 0;
    expect((await ask(a)).status).toBe(200);
    const usage = () => db.rows<{ input_tokens: string; output_tokens: string }>("SELECT input_tokens, output_tokens FROM ai_usage WHERE org_id = $1 AND month = date_trunc('month', now() AT TIME ZONE 'UTC')::date", [a.orgId]);
    expect(await usage()).toEqual([{ input_tokens: '20', output_tokens: '5' }]);
    expect((await ask(a)).status).toBe(200);
    expect(await usage()).toEqual([{ input_tokens: '40', output_tokens: '10' }]);
    const sentBefore = provider.sent.length;
    const refused = await ask(a);
    expect(refused.status).toBe(429);
    expect(code(refused)).toBe('ai_budget_reached');
    expect(provider.sent).toHaveLength(sentBefore);
    expect(await auditFor(a.orgId, 'ai.budget')).toEqual([{ detail: { budget: 30, kind: 'ask' }, actor: a.userId, outcome: 'denied' }]);
    expect((await ask(b)).status).toBe(200);
  });

  it('uses the platform budget when the organisation set none', async () => {
    const owner = await db.signUp('set-default-budget@example.com');
    await put(owner, { enabled: true });
    await db.rows("INSERT INTO ai_usage (org_id, month, input_tokens, output_tokens) VALUES ($1, date_trunc('month', now() AT TIME ZONE 'UTC')::date, $2, 0)", [owner.orgId, DEFAULT_BUDGET]);
    expect(code(await ask(owner))).toBe('ai_budget_reached');
  });

  it('lets only an Owner raise the budget above the platform default, while an Admin may lower, reset or keep it', async () => {
    const { owner, admin } = await team('set-raise@example.com');
    const tooMuch = await put(admin, { monthlyTokenBudget: DEFAULT_BUDGET + 1 });
    expect(tooMuch.status).toBe(403);
    expect(code(tooMuch)).toBe('budget_owner_only');
    expect((await put(admin, { monthlyTokenBudget: 200 })).status).toBe(200);
    expect((await put(owner, { monthlyTokenBudget: 5000 })).body).toMatchObject({ monthlyTokenBudget: 5000 });
    expect((await put(admin, { monthlyTokenBudget: 5000, enabled: true })).status).toBe(200);
    expect((await put(admin, { monthlyTokenBudget: 6000 })).status).toBe(403);
    expect((await put(admin, { monthlyTokenBudget: null })).body).toMatchObject({ monthlyTokenBudget: null });
  });

  it('records how long model calls take and how many tokens they use', async () => {
    const owner = await db.signUp('set-metrics@example.com');
    await put(owner, { enabled: true });
    await ask(owner);
    const text = db.app.get(MetricsService).render();
    expect(text).toContain('# TYPE ai_request_duration_seconds histogram');
    expect(text).toMatch(/ai_request_duration_seconds_count\{provider="openai",outcome="ok"\} \d+/);
    expect(text).toMatch(/ai_tokens_total\{provider="openai",direction="input"\} \d+/);
    expect(text).toMatch(/ai_requests_total\{provider="openai",outcome="ok",kind="ask"\} \d+/);
  });
});
