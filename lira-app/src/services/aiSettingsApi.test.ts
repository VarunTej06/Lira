import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAiSettings, narrowView, putAiSettings } from './aiSettingsApi';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const VIEW = { enabled: true, writesEnabled: false, provider: 'openai', model: null, monthlyTokenBudget: 5000, defaultMonthlyTokenBudget: 100000, platform: { configured: true, providers: [{ id: 'openai', model: 'gpt-x' }] } };
type Call = [string, RequestInit];
const stub = (reply: Response) => {
  const f = vi.fn(async (_url: string, _init?: RequestInit) => reply);
  vi.stubGlobal('fetch', f);
  return () => (f.mock.calls as unknown as Call[]).map(c => [c[1].method, c[0], c[1].body ? JSON.parse(c[1].body as string) : undefined]);
};
afterEach(() => vi.unstubAllGlobals());

describe('Viva settings calls', () => {
  it('read the organisation\'s own route and return the narrowed view', async () => {
    const calls = stub(json(200, { ...VIEW, extra: 'ignored' }));
    const r = await getAiSettings('o 1');
    expect(calls()).toEqual([['GET', '/api/orgs/o%201/ai/settings', undefined]]);
    expect(r).toEqual({ ok: true, view: VIEW });
  });

  it('send only the changes in a PUT', async () => {
    const calls = stub(json(200, VIEW));
    const r = await putAiSettings('o1', { enabled: true, model: null });
    expect(calls()).toEqual([['PUT', '/api/orgs/o1/ai/settings', { enabled: true, model: null }]]);
    expect(r.ok).toBe(true);
  });

  it.each([[403, 'forbidden'], [404, 'not_found'], [400, 'invalid'], [500, 'failed']])('map a %i answer to %s without throwing', async (status, kind) => {
    stub(json(status, { error: { code: 'x', message: 'Nope', fields: { model: 'Bad model' } } }));
    const r = await putAiSettings('o1', { model: 'x' });
    expect(r).toMatchObject({ ok: false, kind, status, message: 'Nope', fields: { model: 'Bad model' } });
  });

  it('report a failed connection as failed with status 0', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const r = await getAiSettings('o1');
    expect(r).toMatchObject({ ok: false, kind: 'failed', status: 0 });
  });

  it('refuse a malformed success answer', async () => {
    stub(json(200, { enabled: 'yes' }));
    const r = await getAiSettings('o1');
    expect(r).toMatchObject({ ok: false, kind: 'failed' });
  });

  it('narrowView rejects nulls, bad providers and missing numbers', () => {
    expect(narrowView(null)).toBeNull();
    expect(narrowView({ ...VIEW, platform: { configured: true, providers: [{ id: 1 }] } })).toBeNull();
    expect(narrowView({ ...VIEW, defaultMonthlyTokenBudget: undefined })).toBeNull();
    expect(narrowView({ ...VIEW, platform: null })).toBeNull();
  });
});
