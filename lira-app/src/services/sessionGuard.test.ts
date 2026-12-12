import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthResult } from './authApi';
import { noteSessionEnded, setReauthPrompter, withReauth } from './sessionGuard';

const go = vi.hoisted(() => vi.fn());
vi.mock('../utils/navigate', () => ({ goTo: go }));

const ok: AuthResult<string> = { ok: true, data: 'done' };
const needsCheck: AuthResult<string> = { ok: false, status: 403, message: 'Check it is you.', reauthRequired: true };

beforeEach(() => { go.mockReset(); });
afterEach(() => { setReauthPrompter(null); });

describe('withReauth', () => {
  it('returns a normal answer without asking anything', async () => {
    const prompter = vi.fn(async () => true);
    setReauthPrompter(prompter);
    expect(await withReauth(async () => ok)).toBe(ok);
    expect(prompter).not.toHaveBeenCalled();
  });

  it('asks once and runs the request again when the check passes', async () => {
    const prompter = vi.fn(async () => true);
    setReauthPrompter(prompter);
    const run = vi.fn<() => Promise<AuthResult<string>>>().mockResolvedValueOnce(needsCheck).mockResolvedValueOnce(ok);
    expect(await withReauth(run)).toBe(ok);
    expect(prompter).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('retries only once: a second demand is returned, not asked again', async () => {
    const prompter = vi.fn(async () => true);
    setReauthPrompter(prompter);
    const run = vi.fn(async () => needsCheck);
    expect(await withReauth(run)).toBe(needsCheck);
    expect(run).toHaveBeenCalledTimes(2);
    expect(prompter).toHaveBeenCalledTimes(1);
  });

  it('shows the original answer when the dialog is cancelled, and does not retry', async () => {
    setReauthPrompter(async () => false);
    const run = vi.fn(async () => needsCheck);
    expect(await withReauth(run)).toBe(needsCheck);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('shows the original answer when nothing can ask, or the dialog breaks', async () => {
    const run = vi.fn(async () => needsCheck);
    expect(await withReauth(run)).toBe(needsCheck);
    setReauthPrompter(async () => { throw new Error('broken'); });
    expect(await withReauth(run)).toBe(needsCheck);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('leaves other failures alone', async () => {
    const prompter = vi.fn(async () => true);
    setReauthPrompter(prompter);
    const forbidden: AuthResult<string> = { ok: false, status: 403, message: 'No.' };
    expect(await withReauth(async () => forbidden)).toBe(forbidden);
    expect(prompter).not.toHaveBeenCalled();
  });

  it('shares one dialog between requests that need the check at the same time', async () => {
    let answer: (v: boolean) => void = () => undefined;
    const prompter = vi.fn(() => new Promise<boolean>(resolve => { answer = resolve; }));
    setReauthPrompter(prompter);
    const make = () => vi.fn<() => Promise<AuthResult<string>>>().mockResolvedValueOnce(needsCheck).mockResolvedValueOnce(ok);
    const both = Promise.all([withReauth(make()), withReauth(make())]);
    await new Promise(r => setTimeout(r, 0));
    answer(true);
    expect(await both).toEqual([ok, ok]);
    expect(prompter).toHaveBeenCalledTimes(1);
  });
});

describe('noteSessionEnded', () => {
  const unauthorised: AuthResult<unknown> = { ok: false, status: 401, message: 'You are not signed in.' };

  it('sends the person to the log-in page when a call of the app answers 401', () => {
    noteSessionEnded('/api/orgs/o1/spaces', unauthorised);
    expect(go).toHaveBeenCalledWith('/login?ended=1');
  });

  it('does not, for a wrong password, a wrong proof or the first who-am-I', () => {
    for (const path of ['/api/auth/login', '/api/me/reauth', '/api/me/password', '/api/me']) noteSessionEnded(path, unauthorised);
    expect(go).not.toHaveBeenCalled();
  });

  it('does not for answers other than 401', () => {
    noteSessionEnded('/api/orgs/o1/spaces', { ok: false, status: 500, message: 'x' });
    noteSessionEnded('/api/orgs/o1/spaces', ok);
    expect(go).not.toHaveBeenCalled();
  });
});
