import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, q, qa, settle, typeInto } from '../../test/render';
import { SecurityPanel } from './SecurityPanel';
import { DialogHost } from '../common/dialogs';
import { ToastsHost } from '../common/Toasts';
import { clearToasts } from '../common/toastStore';
import { must } from '../../utils/must';

const go = vi.hoisted(() => vi.fn());
vi.mock('../../utils/navigate', () => ({ goTo: go }));

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const NOW = Date.now();
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const SESSIONS = [
  { id: 's1', current: true, device: 'Chrome on Windows', ipHint: '203.0.113.0', createdAt: iso(9e8), lastSeenAt: iso(1000), remember: true },
  { id: 's2', current: false, device: 'Safari on iPhone', ipHint: null, createdAt: iso(9e8), lastSeenAt: iso(2 * 3_600_000), remember: false },
  { id: 's3', current: false, device: 'Firefox on Linux', ipHint: '198.51.100.0', createdAt: iso(9e8), lastSeenAt: iso(5 * 60_000), remember: false },
];

let fetchMock: ReturnType<typeof vi.fn>;
let listAnswer: () => Response;
const handlers: Record<string, () => Response> = {};
const callsTo = (method: string, path: string) => fetchMock.mock.calls.filter(c => c[0] === path && (c[1] as RequestInit).method === method);

beforeEach(() => {
  go.mockReset();
  clearToasts();
  for (const k of Object.keys(handlers)) delete handlers[k];
  listAnswer = () => json(200, SESSIONS);
  fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    if (url === '/api/me/two-step') return json(200, { available: false, enabled: false, hasPassword: true });
    if (url === '/api/me/sessions' && init.method === 'GET') return listAnswer();
    return handlers[`${init.method} ${url}`]?.() ?? json(500, {});
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const open = async () => { mount(<><SecurityPanel /><DialogHost /><ToastsHost onView={() => undefined} /></>); await settle(40); };
const rows = () => qa('section[aria-label="Where you\'re signed in"] li');
const toasts = () => qa('li[role="status"], li[role="alert"]').map(t => t.textContent);

describe('where you are signed in', () => {
  it('shows skeleton rows while it loads, then the devices newest first with the marks', async () => {
    mount(<SecurityPanel />);
    expect(qa('[data-skeleton]').length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('Loading where you are signed in');
    await settle(40);
    expect(qa('[data-skeleton]')).toHaveLength(0);
    expect(rows().map(r => r.textContent)).toEqual([
      'Chrome on WindowsThis deviceStays signed inNetwork 203.0.113.0, Active now',
      'Safari on iPhoneActive 2 h agoSign out',
      'Firefox on LinuxNetwork 198.51.100.0, Active 5 min agoSign out',
    ]);
  });

  it('has no Sign out button on this device, and one on each other', async () => {
    await open();
    expect(qa('button', must(rows()[0]))).toHaveLength(0);
    expect(rows().slice(1).every(r => q('button', r)?.textContent === 'Sign out')).toBe(true);
  });

  it('says so when the list is empty', async () => {
    listAnswer = () => json(200, []);
    await open();
    expect(document.body.textContent).toContain('No signed-in devices were found.');
    expect(byText('button', 'Sign out of all other devices')).toBeUndefined();
  });

  it('shows the server\'s message with Try again when the list cannot be read, and recovers', async () => {
    listAnswer = () => json(500, { error: { message: 'The list is not available.' } });
    await open();
    expect(document.body.textContent).toContain('The list is not available.');
    listAnswer = () => json(200, SESSIONS);
    await click(byText('button', 'Try again'));
    await settle(40);
    expect(rows()).toHaveLength(3);
  });

  it('signs out one device, says so, and reads the list again', async () => {
    handlers['DELETE /api/me/sessions/s2'] = () => new Response(null, { status: 204 });
    await open();
    listAnswer = () => json(200, [SESSIONS[0], SESSIONS[2]]);
    await click(byText('button', 'Sign out', must(rows()[1])));
    await settle(40);
    expect(callsTo('DELETE', '/api/me/sessions/s2')).toHaveLength(1);
    expect(toasts()).toContain('Signed out of Safari on iPhone.');
    expect(rows()).toHaveLength(2);
  });

  it('tells the person when that device was already gone (404)', async () => {
    handlers['DELETE /api/me/sessions/s2'] = () => json(404, { error: { message: 'That device is not signed in any more.' } });
    await open();
    await click(byText('button', 'Sign out', must(rows()[1])));
    await settle(40);
    expect(toasts().join('')).toContain('That device is not signed in any more.');
  });

  it('signs out all the others only after a confirm, and says how many', async () => {
    handlers['POST /api/me/sessions/revoke-others'] = () => json(200, { ended: 2 });
    await open();
    await click(byText('button', 'Sign out of all other devices'));
    await settle(40);
    expect(callsTo('POST', '/api/me/sessions/revoke-others')).toHaveLength(0); // waits for the confirm
    await click(byText('button', 'Cancel'));
    await settle(40);
    expect(callsTo('POST', '/api/me/sessions/revoke-others')).toHaveLength(0);
    await click(byText('button', 'Sign out of all other devices'));
    await settle(40);
    await click(byText('button', 'Sign out others'));
    await settle(60);
    expect(callsTo('POST', '/api/me/sessions/revoke-others')).toHaveLength(1);
    expect(toasts()).toContain('Signed out of 2 other devices.');
  });

  it('shows a popup when ending the others fails', async () => {
    handlers['POST /api/me/sessions/revoke-others'] = () => json(500, { error: { message: 'Could not sign them out.' } });
    await open();
    await click(byText('button', 'Sign out of all other devices'));
    await settle(40);
    await click(byText('button', 'Sign out others'));
    await settle(60);
    expect(toasts().join('')).toContain('Could not sign them out.');
  });
});

describe('change password', () => {
  const fill = async (current: string, next: string) => {
    await typeInto(q<HTMLInputElement>('#current-password'), current);
    await typeInto(q<HTMLInputElement>('#new-password'), next);
    await click(byText('button', 'Change password'));
    await settle(40);
  };

  it('does not call the server for an empty or short password, and says what is wrong', async () => {
    await open();
    await fill('', 'short');
    expect(qa('[role="alert"]').map(a => a.textContent)).toEqual(['Enter your current password.', 'Use at least 10 characters.']);
    expect(callsTo('POST', '/api/me/password')).toHaveLength(0);
  });

  it('sends both passwords, empties the form, says other devices were signed out and reads the list again', async () => {
    handlers['POST /api/me/password'] = () => new Response(null, { status: 204 });
    await open();
    await fill('old-password-123', 'new-password-456');
    expect(JSON.parse((callsTo('POST', '/api/me/password')[0][1] as RequestInit).body as string)).toEqual({ currentPassword: 'old-password-123', newPassword: 'new-password-456' });
    expect(toasts()).toContain('Password changed. Your other devices were signed out.');
    expect(must(q<HTMLInputElement>('#new-password')).value).toBe('');
    expect(callsTo('GET', '/api/me/sessions').length).toBeGreaterThanOrEqual(2);
  });

  it('shows a wrong current password under its field and keeps what was typed', async () => {
    handlers['POST /api/me/password'] = () => json(401, { error: { code: 'wrong_password', message: 'Wrong.', fields: { currentPassword: 'That is not your current password.' } } });
    await open();
    await fill('wrong-password-1', 'new-password-456');
    expect(qa('[role="alert"]').map(a => a.textContent)).toContain('That is not your current password.');
    expect(must(q<HTMLInputElement>('#new-password')).value).toBe('new-password-456');
    expect(go).not.toHaveBeenCalled();
  });

  it('shows a message of the whole form when the server gives none for a field', async () => {
    handlers['POST /api/me/password'] = () => json(400, { error: { code: 'wrong_password', message: 'The current password is not correct.' } });
    await open();
    await fill('wrong-password-1', 'new-password-456');
    expect(qa('[role="alert"]').map(a => a.textContent)).toContain('The current password is not correct.');
  });
});
