import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { byText, cleanup, click, mount, press, q, settle, typeInto } from '../../test/render';
import { must } from '../../utils/must';
import { appStorage } from '../../utils/appStorage';
import { currentRequest, finish } from '../common/dialogStore';
import { AccountDropdown } from './AccountDropdown';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); localStorage.clear(); });

const show = () => mount(<MemoryRouter><AccountDropdown /></MemoryRouter>);
const trigger = () => must(q('button[title="Your account"]'));
const menu = async () => { await click(trigger()); };
const item = (label: string) => must(byText('button', label));
const fieldByLabel = (label: string) => must(q<HTMLInputElement>(`#${must(byText('label', label)).getAttribute('for')}`));

describe('AccountDropdown in the local edition', () => {
  it('names the button after the initials it shows, falling back to the default profile', () => {
    show();
    expect(trigger().getAttribute('aria-label')).toBe('VY your account');
  });
  it('uses the saved profile when there is one', () => {
    appStorage.set('lira_user_initials', 'MR');
    show();
    expect(trigger().getAttribute('aria-label')).toBe('MR your account');
  });
  it('opens the menu with the name and email, and closes it on Escape and on a click outside', async () => {
    show();
    await menu();
    expect(document.body.textContent).toContain('Varuntej Yadla');
    await press('Escape');
    expect(byText('button', 'Profile')).toBeUndefined();
    await menu();
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await settle(5);
    expect(byText('button', 'Profile')).toBeUndefined();
  });
  it('edits and saves the profile, remembering all four values', async () => {
    show();
    await menu();
    await click(item('Profile'));
    await typeInto(fieldByLabel('Full Name'), 'Maya Rao');
    await typeInto(fieldByLabel('Initials'), 'mr');
    await click(item('Save Profile'));
    expect(appStorage.get('lira_user_name')).toBe('Maya Rao');
    expect(appStorage.get('lira_user_initials')).toBe('MR');
    expect(JSON.parse(must(appStorage.get('lira_user_profile'))).name).toBe('Maya Rao');
    expect(trigger().getAttribute('aria-label')).toBe('MR your account');
  });
  it('closes without saving anything when the profile was not changed', async () => {
    show();
    await menu();
    await click(item('Profile'));
    await click(item('Save Profile'));
    expect(appStorage.get('lira_user_profile')).toBeNull();
  });
  it('closes the profile dialog with Cancel and leaves what was typed unsaved', async () => {
    show();
    await menu();
    await click(item('Profile'));
    await typeInto(fieldByLabel('Email Address'), 'new@example.com');
    await click(item('Cancel'));
    expect(appStorage.get('lira_user_email')).toBeNull();
  });
  it('opens the same profile dialog from "Account settings"', async () => {
    show();
    await menu();
    await click(item('Account settings'));
    expect(document.body.textContent).toContain('Profile & Account Settings');
  });
  it('explains that there is only one local account', async () => {
    show();
    await menu();
    await click(item('Switch account'));
    expect(must(currentRequest()).title).toBe('Switch account');
    finish(must(currentRequest()), true);
  });
  it('explains that log out has no meaning offline', async () => {
    show();
    await menu();
    await click(item('Log out'));
    expect(must(currentRequest()).title).toBe('Log out');
    finish(must(currentRequest()), true);
  });
});
