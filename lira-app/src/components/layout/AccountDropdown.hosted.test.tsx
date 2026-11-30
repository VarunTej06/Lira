import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { act } from 'react';
import { byText, cleanup, click, mount, press, q, settle } from '../../test/render';
import { setActiveOrg, setOrganisations } from '../../utils/hostedOrg';
import { AccountDropdown } from './AccountDropdown';
import { must } from '../../utils/must';

const go = vi.hoisted(() => vi.fn());
vi.mock('../../utils/navigate', () => ({ goTo: go }));
vi.mock('../../utils/edition', async importOriginal => ({ ...(await importOriginal<typeof import('../../utils/edition')>()), isHosted: () => true }));

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => { go.mockReset(); fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 })); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); setOrganisations([]); setActiveOrg(null); localStorage.clear(); });

function Where() { return <p id="where">{useLocation().pathname}</p>; }
const open = () => mount(<MemoryRouter initialEntries={['/for-you']}><AccountDropdown /><Where /></MemoryRouter>);

describe('Log out in the hosted edition', () => {
  it('ends the session on the server and then opens the log-in page', async () => {
    open();
    await click(q('button[title="Your account"]'));
    await click(byText('button', 'Log out'));
    await settle(50);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/auth/logout');
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe('POST');
    expect(go).toHaveBeenCalledWith('/login');
  });
});

describe('switching workspace in the hosted edition', () => {
  const mine = { orgId: 'own', orgName: 'Asha Rao space', role: 'owner' };
  const shared = { orgId: 'theirs', orgName: 'Acme', role: 'member' };

  it('edge case: offers nothing to switch when the person is in one workspace only', async () => {
    setOrganisations([mine]); setActiveOrg('own', 'owner');
    open();
    await click(q('button[title="Your account"]'));
    expect(byText('button', 'My workspace')).toBeUndefined();
  });

  it('lists their own and the shared workspace, marks the open one, and switches to the other with a reload', async () => {
    setOrganisations([mine, shared]); setActiveOrg('own', 'owner');
    open();
    await click(q('button[title="Your account"]'));
    expect(must(byText('button', 'My workspace')).getAttribute('aria-current')).toBe('true');
    await click(byText('button', 'My workspace'));
    expect(go).not.toHaveBeenCalled(); // already open
    await click(q('button[title="Your account"]'));
    await click(byText('button', 'Acme (invited)'));
    expect(localStorage.getItem('lira_workspace')).toBe('theirs');
    expect(go).toHaveBeenCalledWith('/app');
  });

  it('forgets the choice at log out, so the next sign-in opens their own workspace', async () => {
    localStorage.setItem('lira_workspace', 'theirs');
    open();
    await click(q('button[title="Your account"]'));
    await click(byText('button', 'Log out'));
    await settle(50);
    expect(localStorage.getItem('lira_workspace')).toBeNull();
  });
});

describe('Settings in the hosted edition', () => {
  it('is in the account menu and opens the Settings page', async () => {
    open();
    await click(q('button[title="Your account"]'));
    await click(byText('button', 'Settings'));
    expect(must(q('#where')).textContent).toBe('/settings');
  });

  it('no longer lists Teams and access, Security or Calls in the menu, because they are pages inside Settings', async () => {
    open();
    await click(q('button[title="Your account"]'));
    for (const gone of ['Teams and access', 'Security', 'Calls']) expect(byText('button', gone)).toBeUndefined();
    expect(byText('button', 'Account settings')).toBeUndefined();
  });
});

describe('closing the account menu without choosing anything', () => {
  it('closes on Escape and on a click elsewhere, and does nothing else', async () => {
    open();
    await click(q('button[title="Your account"]'));
    expect(byText('button', 'Log out')).toBeDefined();
    await press('Escape');
    expect(byText('button', 'Log out')).toBeUndefined();
    await click(q('button[title="Your account"]'));
    await act(async () => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
    expect(byText('button', 'Log out')).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
  });

  it('closes on a second press of the avatar', async () => {
    open();
    await click(q('button[title="Your account"]'));
    await click(q('button[title="Your account"]'));
    expect(byText('button', 'Log out')).toBeUndefined();
  });

  it('shows the saved name and address, and the initials on the avatar, instead of the built-in profile', async () => {
    localStorage.setItem('lira_user_name', 'Asha Rao');
    localStorage.setItem('lira_user_email', 'asha@example.com');
    localStorage.setItem('lira_user_initials', 'AR');
    open();
    expect(must(q('button[title="Your account"]')).textContent).toContain('AR');
    await click(q('button[title="Your account"]'));
    expect(document.body.textContent).toContain('Asha Rao');
    expect(document.body.textContent).toContain('asha@example.com');
  });
});
