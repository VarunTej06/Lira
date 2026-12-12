import { afterEach, describe, expect, it, vi } from 'vitest';
import { changePassword, endOtherSessions, endSession, listSessions, reauth } from './sessionsApi';

const go = vi.hoisted(() => vi.fn());
vi.mock('../utils/navigate', () => ({ goTo: go }));

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const stubFetch = (reply: () => Response | Promise<Response>) => { const f = vi.fn(async () => reply()); vi.stubGlobal('fetch', f); return f; };
const call = (f: ReturnType<typeof vi.fn>, n = 0) => f.mock.calls[n] as unknown as [string, RequestInit];

afterEach(() => { vi.unstubAllGlobals(); go.mockReset(); });

describe('sessions', () => {
  it('lists, ends one and ends the others with their own addresses and methods', async () => {
    const f = stubFetch(() => json(200, []));
    await listSessions();
    await endSession('a/b');
    await endOtherSessions();
    expect(f.mock.calls.map(c => [(c as unknown as [string, RequestInit])[0], (c as unknown as [string, RequestInit])[1].method])).toEqual([
      ['/api/me/sessions', 'GET'], ['/api/me/sessions/a%2Fb', 'DELETE'], ['/api/me/sessions/revoke-others', 'POST']]);
  });

  it('gives the sessions and the count', async () => {
    stubFetch(() => json(200, [{ id: 's1', current: true, device: 'Chrome on Windows', ipHint: null, createdAt: 'a', lastSeenAt: 'b', remember: false }]));
    expect(await listSessions()).toMatchObject({ ok: true, data: [{ id: 's1' }] });
    stubFetch(() => json(200, { ended: 2 }));
    expect(await endOtherSessions()).toEqual({ ok: true, data: { ended: 2 } });
  });

  it('says 404 when the session is not the person\'s own', async () => {
    stubFetch(() => json(404, { error: { message: 'Not found.' } }));
    expect(await endSession('x')).toMatchObject({ ok: false, status: 404, message: 'Not found.' });
  });

  it('sends the person to log in on a 401, and reports no connection instead of throwing', async () => {
    stubFetch(() => json(401, { error: { message: 'You are not signed in.' } }));
    expect(await listSessions()).toMatchObject({ ok: false, status: 401 });
    expect(go).toHaveBeenCalledWith('/login?ended=1');
    stubFetch(() => { throw new TypeError('Failed to fetch'); });
    expect(await listSessions()).toMatchObject({ ok: false, status: 0, message: expect.stringMatching(/Could not reach the server/) });
  });
});

describe('changePassword', () => {
  it('posts both passwords in the body only', async () => {
    const f = stubFetch(() => new Response(null, { status: 204 }));
    expect(await changePassword('old-password-1', 'new-password-22')).toEqual({ ok: true, data: undefined });
    expect(call(f)[0]).toBe('/api/me/password');
    expect(JSON.parse(call(f)[1].body as string)).toEqual({ currentPassword: 'old-password-1', newPassword: 'new-password-22' });
  });

  it('returns the server\'s words for a wrong current password, without going to log in', async () => {
    stubFetch(() => json(401, { error: { code: 'wrong_password', message: 'That is not your current password.', fields: { currentPassword: 'That is not your current password.' } } }));
    expect(await changePassword('x', 'new-password-22')).toMatchObject({ ok: false, status: 401, fields: { currentPassword: 'That is not your current password.' } });
    expect(go).not.toHaveBeenCalled();
  });
});

describe('reauth', () => {
  it('is ok on 204, and sends the proof as typed', async () => {
    const f = stubFetch(() => new Response(null, { status: 204 }));
    expect(await reauth({ password: 'pw-1234567890' })).toEqual({ kind: 'ok' });
    expect(call(f)[0]).toBe('/api/me/reauth');
    expect(JSON.parse(call(f)[1].body as string)).toEqual({ password: 'pw-1234567890' });
  });

  it('says google when the account has only Google', async () => {
    stubFetch(() => json(200, { method: 'google' }));
    expect(await reauth({ password: 'x' })).toEqual({ kind: 'google' });
  });

  it('says wrong on 401 (and does not leave the page), failed on anything else', async () => {
    stubFetch(() => json(401, { error: { message: 'That is not right.' } }));
    expect(await reauth({ code: '000000' })).toEqual({ kind: 'wrong', message: 'That is not right.' });
    expect(go).not.toHaveBeenCalled();
    stubFetch(() => json(429, { error: { message: 'Too many attempts.' } }));
    expect(await reauth({ code: '000000' })).toEqual({ kind: 'failed', message: 'Too many attempts.' });
    stubFetch(() => { throw new TypeError('Failed to fetch'); });
    expect(await reauth({ code: '1' })).toMatchObject({ kind: 'failed' });
  });

  it('never asks for another proof when the re-check itself is refused as needing one', async () => {
    const f = stubFetch(() => json(403, { error: { code: 'reauth_required', message: 'Check.' } }));
    expect(await reauth({ code: '1' })).toMatchObject({ kind: 'failed' });
    expect(f).toHaveBeenCalledTimes(1);
  });
});
