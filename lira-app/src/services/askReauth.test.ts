import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askReauth } from './askReauth';

const dialogs = vi.hoisted(() => ({ promptDialog: vi.fn(), alertDialog: vi.fn() }));
const go = vi.hoisted(() => vi.fn());
vi.mock('../components/common/dialogStore', () => dialogs);
vi.mock('../utils/navigate', () => ({ goTo: go }));

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
let twoStep = false;
let hasPassword = true;
let proofs: Response[] = [];
let fetchMock: ReturnType<typeof vi.fn>;
const sent = (path: string) => fetchMock.mock.calls.filter(c => c[0] === path).map(c => JSON.parse((c[1] as RequestInit).body as string) as unknown);

beforeEach(() => {
  twoStep = false;
  hasPassword = true;
  proofs = [];
  dialogs.promptDialog.mockReset();
  dialogs.alertDialog.mockReset().mockResolvedValue(undefined);
  go.mockReset();
  fetchMock = vi.fn(async (url: string) => {
    if (url === '/api/me/two-step') return json(200, { available: true, enabled: twoStep, hasPassword });
    if (url === '/api/me/reauth') return proofs.shift() ?? new Response(null, { status: 204 });
    return new Response(null, { status: 204 });
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('askReauth', () => {
  it('asks for the password in a hidden field and is true when it is right', async () => {
    dialogs.promptDialog.mockResolvedValueOnce('right-password-1');
    expect(await askReauth()).toBe(true);
    expect(dialogs.promptDialog).toHaveBeenCalledWith(expect.objectContaining({ label: 'Password', secret: true }));
    expect(sent('/api/me/reauth')).toEqual([{ password: 'right-password-1' }]);
  });

  it('asks for a code, in a visible field, when two-step sign-in is on', async () => {
    twoStep = true;
    dialogs.promptDialog.mockResolvedValueOnce('123456');
    expect(await askReauth()).toBe(true);
    expect(dialogs.promptDialog).toHaveBeenCalledWith(expect.objectContaining({ label: 'Code', secret: false }));
    expect(sent('/api/me/reauth')).toEqual([{ code: '123456' }]);
  });

  it('goes straight to sign in again, with no password box, for an account that has only Google', async () => {
    hasPassword = false;
    expect(await askReauth()).toBe(false);
    expect(dialogs.promptDialog).not.toHaveBeenCalled();
    expect(dialogs.alertDialog).toHaveBeenCalledWith(expect.objectContaining({ title: 'Sign in again' }));
    expect(sent('/api/me/reauth')).toEqual([]);
    expect(go).toHaveBeenCalledWith('/login');
  });

  it('is false at once when the person cancels, and sends nothing', async () => {
    dialogs.promptDialog.mockResolvedValueOnce(null);
    expect(await askReauth()).toBe(false);
    expect(sent('/api/me/reauth')).toEqual([]);
  });

  it('asks again with the reason after a wrong password, and gives up after three', async () => {
    proofs = [1, 2, 3].map(() => json(401, { error: { message: 'That password is not right.' } }));
    dialogs.promptDialog.mockResolvedValue('nope');
    expect(await askReauth()).toBe(false);
    expect(dialogs.promptDialog).toHaveBeenCalledTimes(3);
    expect(dialogs.promptDialog.mock.calls[1][0].message).toContain('That password is not right.');
  });

  it('can succeed on the second try', async () => {
    proofs = [json(401, { error: { message: 'Wrong.' } })];
    dialogs.promptDialog.mockResolvedValueOnce('bad').mockResolvedValueOnce('good');
    expect(await askReauth()).toBe(true);
  });

  it('sends a Google-only account to sign in again', async () => {
    proofs = [json(200, { method: 'google' })];
    dialogs.promptDialog.mockResolvedValueOnce('x');
    expect(await askReauth()).toBe(false);
    expect(dialogs.alertDialog).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.some(c => c[0] === '/api/auth/logout')).toBe(true);
    expect(go).toHaveBeenCalledWith('/login');
  });
});
