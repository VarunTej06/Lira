import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { byText, cleanup, click, mount, q, qa, settle, typeInto } from '../../test/render';
import { PublicSite } from './PublicSite';
import { must } from '../../utils/must';

const go = vi.hoisted(() => vi.fn());
vi.mock('../../utils/navigate', () => ({ goTo: go }));

/** These tests wait on real timers (typing, card travel, redirects), so under coverage the default 5 s limit was too tight. */
const SLOW = 30_000;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => { go.mockReset(); fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

async function visit(path: string) {
  mount(<MemoryRouter initialEntries={[path]}><PublicSite /></MemoryRouter>);
  await settle(400);
}
const callsTo = (path: string) => fetchMock.mock.calls.filter(c => c[0] === path);
const logins = () => callsTo('/api/auth/login');
const body = (path = '/api/auth/login') => JSON.parse((callsTo(path)[0][1] as RequestInit).body as string);
/** Everything answers as the given reply except the page's own "is someone already signed in" question, which says no. */
const answerAs = (reply: () => Response) => fetchMock.mockImplementation(async (url: string) => (url === '/api/me' ? json(401, { error: { message: 'Sign in.' } }) : reply()));
const alerts = () => qa('[role="alert"]').map(a => a.textContent);

describe('log in', () => {
  it('does not call the server until both fields are filled in correctly', async () => {
    await visit('/login');
    await click(byText('button', 'Log in'));
    expect(alerts()).toEqual(['Enter your email.', 'Enter your password.']);
    expect(fetchMock.mock.calls.filter(c => String(c[0]).includes('/auth/login'))).toHaveLength(0); // the page may ask which ways of signing in are offered, but never sends a log-in
  });

  it('sends the email and password, and opens the app on success', async () => {
    answerAs(() => json(200, { user: { id: '1', email: 'asha@example.com', name: 'Asha' }, organisations: [] }));
    await visit('/login');
    await typeInto(q<HTMLInputElement>('#email'), 'asha@example.com');
    await typeInto(q<HTMLInputElement>('#password'), 'a-long-enough-password');
    await click(q('#remember'));
    await click(byText('button', 'Log in'));
    await settle(50);
    expect(logins()).toHaveLength(1);
    expect(body()).toEqual({ email: 'asha@example.com', password: 'a-long-enough-password', remember: true });
    expect(go).toHaveBeenCalledWith('/app');
  });

  it('shows the server message for a wrong password, stays on the page, and keeps the typing', async () => {
    answerAs(() => json(401, { error: { code: 'unauthorised', message: 'The email or password is not correct.' } }));
    await visit('/login');
    await typeInto(q<HTMLInputElement>('#email'), 'asha@example.com');
    await typeInto(q<HTMLInputElement>('#password'), 'wrong-password-here');
    await click(byText('button', 'Log in'));
    await settle(50);
    expect(alerts()).toContain('The email or password is not correct.');
    expect(go).not.toHaveBeenCalled();
    expect(must(q<HTMLInputElement>('#email')).value).toBe('asha@example.com');
    expect(must(byText<HTMLButtonElement>('button', 'Log in')).disabled).toBe(false);
  });

  it('says so when the server cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await visit('/login');
    await typeInto(q<HTMLInputElement>('#email'), 'asha@example.com');
    await typeInto(q<HTMLInputElement>('#password'), 'whatever-password');
    await click(byText('button', 'Log in'));
    await settle(50);
    expect(alerts().join(' ')).toMatch(/Could not reach the server/);
  });

  it('keeps the button off while the request is out, so a double click sends once', async () => {
    let finish: (r: Response) => void = () => undefined;
    fetchMock.mockImplementation(() => new Promise<Response>(resolve => { finish = resolve; }));
    await visit('/login');
    await typeInto(q<HTMLInputElement>('#email'), 'asha@example.com');
    await typeInto(q<HTMLInputElement>('#password'), 'whatever-password');
    await click(byText('button', 'Log in'));
    const busy = must(byText<HTMLButtonElement>('button', 'Signing in'));
    expect(busy.disabled).toBe(true);
    await click(busy);
    expect(logins()).toHaveLength(1);
    finish(json(200, {}));
    await settle(50);
  });
});

describe('sign up', () => {
  async function toDetails(email = 'asha@example.com') {
    await visit(`/signup?email=${encodeURIComponent(email)}`);
    await click(byText('button', 'Sign up'));
  }

  it('checks the name and a password of ten characters before it calls the server', async () => {
    await toDetails();
    await typeInto(q<HTMLInputElement>('#password'), 'short');
    await click(byText('button', 'Create account'));
    expect(alerts()).toEqual(['Enter your name.', 'Use at least 10 characters.']);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('creates the account and opens the app', async () => {
    fetchMock.mockResolvedValue(json(201, { user: { id: '1', email: 'asha@example.com', name: 'Asha Rao' }, organisations: [] }));
    await toDetails();
    await typeInto(q<HTMLInputElement>('#name'), 'Asha Rao');
    await typeInto(q<HTMLInputElement>('#password'), 'a-long-enough-password');
    await click(byText('button', 'Create account'));
    await settle(50);
    expect(callsTo('/api/auth/signup')).toHaveLength(1);
    expect(body('/api/auth/signup')).toEqual({ name: 'Asha Rao', email: 'asha@example.com', password: 'a-long-enough-password' });
    expect(go).toHaveBeenCalledWith('/app');
  });

  it('says when the email already has an account, and offers to log in', async () => {
    fetchMock.mockResolvedValue(json(409, { error: { code: 'conflict', message: 'An account with this email already exists.' } }));
    await toDetails();
    await typeInto(q<HTMLInputElement>('#name'), 'Asha Rao');
    await typeInto(q<HTMLInputElement>('#password'), 'a-long-enough-password');
    await click(byText('button', 'Create account'));
    await settle(50);
    expect(alerts()).toContain('An account with this email already exists.');
    expect(must(q('[role="dialog"]')).textContent).toContain('Already have an account? Log in');
    expect(go).not.toHaveBeenCalled();
  });

  it('shows the server\'s message for a field it refuses', async () => {
    fetchMock.mockResolvedValue(json(400, { error: { code: 'invalid_input', message: 'Some fields need attention.', fields: { name: 'Use at most 100 characters.' } } }));
    await toDetails();
    await typeInto(q<HTMLInputElement>('#name'), 'Asha Rao');
    await typeInto(q<HTMLInputElement>('#password'), 'a-long-enough-password');
    await click(byText('button', 'Create account'));
    await settle(50);
    expect(must(q('#name-error')).textContent).toBe('Use at most 100 characters.');
  });
});

describe('a person who is already signed in', () => {
  it('goes straight to the app from the landing page and from log in, and is not sent there from sign up or the legal pages', async () => {
    fetchMock.mockResolvedValue(json(200, { user: { id: '1', email: 'asha@example.com', name: 'Asha' }, organisations: [] }));
    for (const path of ['/', '/login']) { go.mockReset(); cleanup(); await visit(path); expect(go, path).toHaveBeenCalledWith('/app'); }
    for (const path of ['/signup', '/terms']) { go.mockReset(); cleanup(); await visit(path); expect(go, path).not.toHaveBeenCalled(); }
  }, SLOW);
});

describe('coming from an invitation', () => {
  const TOKEN = 'B'.repeat(43);
  const next = encodeURIComponent(`/invite?token=${TOKEN}`);

  it('log-in goes back to the invitation after a correct password, and to the app when the address is anything else', async () => {
    answerAs(() => json(200, { user: { id: '1', email: 'asha@example.com', name: 'Asha' }, organisations: [] }));
    for (const [query, where] of [[next, `/invite?token=${TOKEN}`], [encodeURIComponent('https://evil.example/'), '/app'], ['', '/app']] as const) {
      go.mockReset(); cleanup();
      await visit(`/login${query ? `?next=${query}` : ''}`);
      await typeInto(q<HTMLInputElement>('#email'), 'asha@example.com');
      await typeInto(q<HTMLInputElement>('#password'), 'a-long-enough-password');
      await click(byText('button', 'Log in'));
      await settle(50);
      expect(go, query).toHaveBeenCalledWith(where);
    }
  }, SLOW);

  it('sign-up goes back to the invitation after the account is made', async () => {
    answerAs(() => json(201, { user: { id: '1', email: 'asha@example.com', name: 'Asha Rao' }, organisations: [] }));
    await visit(`/signup?email=asha%40example.com&next=${next}`);
    await click(byText('button', 'Sign up'));
    await typeInto(q<HTMLInputElement>('#name'), 'Asha Rao');
    await typeInto(q<HTMLInputElement>('#password'), 'a-long-enough-password');
    await click(byText('button', 'Create account'));
    await settle(50);
    expect(go).toHaveBeenCalledWith(`/invite?token=${TOKEN}`);
  });
});

describe('log in and sign up with bad input or a failing server', () => {
  it('log in refuses an email that is not an address, and a password over 128 characters, without calling the server', async () => {
    await visit('/login');
    await typeInto(q<HTMLInputElement>('#email'), 'asha@');
    await typeInto(q<HTMLInputElement>('#password'), 'x'.repeat(129));
    await click(byText('button', 'Log in'));
    expect(alerts()).toEqual(['Enter an email like you@example.com.', 'Use at most 128 characters.']);
    expect(logins()).toHaveLength(0);
  });

  it('log in shows the server message when it is down, keeps the typing and lets the person press the button again', async () => {
    answerAs(() => json(503, { error: { code: 'unavailable', message: 'The service is busy. Try again in a moment.' } }));
    await visit('/login');
    await typeInto(q<HTMLInputElement>('#email'), 'asha@example.com');
    await typeInto(q<HTMLInputElement>('#password'), 'a-long-enough-password');
    await click(byText('button', 'Log in'));
    await settle(50);
    expect(alerts()).toContain('The service is busy. Try again in a moment.');
    expect(must(q<HTMLInputElement>('#password')).value).toBe('a-long-enough-password');
    await click(byText('button', 'Log in'));
    await settle(50);
    expect(logins()).toHaveLength(2);
    expect(go).not.toHaveBeenCalled();
  });

  it('sign up shows that the server cannot be reached, stays on the form and keeps what was typed', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await visit(`/signup?email=${encodeURIComponent('asha@example.com')}`);
    await click(byText('button', 'Sign up'));
    await typeInto(q<HTMLInputElement>('#name'), 'Asha Rao');
    await typeInto(q<HTMLInputElement>('#password'), 'a-long-enough-password');
    await click(byText('button', 'Create account'));
    await settle(50);
    expect(alerts().join(' ')).toMatch(/Could not reach the server/);
    expect(must(q<HTMLInputElement>('#name')).value).toBe('Asha Rao');
    expect(go).not.toHaveBeenCalled();
  });

  it('sign up refuses a name of more than 100 characters before it calls the server', async () => {
    await visit(`/signup?email=${encodeURIComponent('asha@example.com')}`);
    await click(byText('button', 'Sign up'));
    await typeInto(q<HTMLInputElement>('#name'), 'A'.repeat(101));
    await typeInto(q<HTMLInputElement>('#password'), 'a-long-enough-password');
    await click(byText('button', 'Create account'));
    expect(alerts()).toEqual(['Use at most 100 characters.']);
    expect(callsTo('/api/auth/signup')).toHaveLength(0);
  });

  it('log in goes to the app, not to another site, when the next address is a protocol-relative link', async () => {
    answerAs(() => json(200, { user: { id: '1', email: 'asha@example.com', name: 'Asha' }, organisations: [] }));
    await visit(`/login?next=${encodeURIComponent('//evil.example/x')}`);
    await typeInto(q<HTMLInputElement>('#email'), 'asha@example.com');
    await typeInto(q<HTMLInputElement>('#password'), 'a-long-enough-password');
    await click(byText('button', 'Log in'));
    await settle(50);
    expect(go).toHaveBeenCalledWith('/app');
  });
});

describe('after the session ended', () => {
  it('says plainly that the person was signed out for being away, and only then', async () => {
    answerAs(() => json(200, {}));
    await visit('/login?ended=1');
    expect(alerts()).toContain('You were signed out after being away for a while. Sign in again.');
    cleanup();
    await visit('/login');
    expect(alerts().join('')).not.toContain('signed out');
  }, SLOW);
});
