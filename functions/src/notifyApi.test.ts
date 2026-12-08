import { describe, expect, it, vi } from 'vitest';
import { notifyApi } from './notifyApi';

const target = { apiBaseUrl: 'https://api.example.invalid', audience: 'api://x' };
const report = { blobPath: 'o/1/a', verdict: 'clean' as const, eventId: 'e1' };
const run = (fetchImpl: typeof fetch) => notifyApi(target, report, { getToken: async () => 'tok', fetch: fetchImpl });
const answer = (status: number) => vi.fn(async () => new Response(null, { status })) as unknown as typeof fetch;

describe('notifyApi', () => {
  it('posts the report with a bearer token and a timeout, and finishes on 204', async () => {
    const f = answer(204);
    const getToken = vi.fn(async () => 'tok');
    expect(await notifyApi(target, report, { getToken, fetch: f })).toBe('done');
    expect(getToken).toHaveBeenCalledWith('api://x/.default');
    const [url, init] = vi.mocked(f).mock.calls[0];
    expect(url).toBe('https://api.example.invalid/internal/attachments/scan-result');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer tok');
    expect(JSON.parse(String(init?.body))).toEqual(report);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });
  it('treats 404 as a row that is gone', async () => { expect(await run(answer(404))).toBe('gone'); });
  it('does not retry a 401 or 400', async () => {
    expect(await run(answer(401))).toBe('rejected');
    expect(await run(answer(400))).toBe('rejected');
  });
  it('throws on a 500 so the event is delivered again', async () => {
    await expect(run(answer(500))).rejects.toThrow(/500/);
  });
  it('throws when the network fails', async () => {
    await expect(run(vi.fn(async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch)).rejects.toThrow('fetch failed');
  });
  it('throws when the call times out', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort(new DOMException('timed out', 'TimeoutError')));
    const hang = vi.fn(async (_u: unknown, init?: RequestInit) => { init?.signal?.throwIfAborted(); return new Response(null, { status: 204 }); }) as unknown as typeof fetch;
    await expect(run(hang)).rejects.toThrow('timed out');
    expect(timeout).toHaveBeenCalledWith(10_000);
    timeout.mockRestore();
  });
  it('throws when no token can be had', async () => {
    await expect(notifyApi(target, report, { getToken: async () => { throw new Error('no identity'); }, fetch: answer(204) })).rejects.toThrow('no identity');
  });
});
