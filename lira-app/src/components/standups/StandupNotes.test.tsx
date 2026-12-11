import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, q, qa, settle, typeInto } from '../../test/render';
import { setActiveOrg } from '../../utils/hostedOrg';
import { forgetCallAccess } from '../standup/useCallAccess';
import { StandupNotes } from './StandupNotes';

const access = vi.hoisted(() => ({ myAccess: vi.fn() }));
vi.mock('../../services/accessApi', () => access);
const api = vi.hoisted(() => ({ listEntries: vi.fn(), entryChanges: vi.fn(), saveMyEntry: vi.fn(), deleteMyEntry: vi.fn() }));
vi.mock('../../services/standupsApi', () => api);
const dialog = vi.hoisted(() => ({ confirmDialog: vi.fn(async () => true) }));
vi.mock('../common/dialogStore', () => dialog);
vi.mock('../../utils/clock', () => ({ currentTimeMs: () => new Date(2026, 11, 9, 9, 42).getTime() }));

const ok = <T,>(data: T) => ({ ok: true as const, data });
const fail = (status: number, message = 'No.') => ({ ok: false as const, status, message });
const entry = (over: Record<string, unknown>) => ({ id: 'e1', userId: 'u2', name: 'Asha R.', day: '2026-12-09', done: 'PAY-38 review', doing: 'PAY-44 schema', blockers: '', version: 1, updatedAt: '', mine: false, ...over });
const mine = entry({ id: 'm1', userId: 'u1', name: 'Me', done: 'Webhook tests', mine: true });
const changes = { since: '2026-12-08', people: [{ userId: 'u2', name: 'Asha R.', changes: [{ key: 'PAY-38', title: 'Review', from: 'inprogress', to: 'done', at: '2026-12-08T10:00:00Z' }] }] };
const scope = { type: 'space' as const, id: 'space:6', name: 'Payments' };

const open = async (expected?: { id: string; name: string }[]) => { mount(<StandupNotes scope={scope} expected={expected} />); await settle(40); };
const field = (label: string) => must(byText<HTMLLabelElement>('label', label)).control as HTMLTextAreaElement;
import { must } from '../../utils/must';

beforeEach(() => {
  Object.values({ ...access, ...api, ...dialog }).forEach(f => { f.mockReset(); });
  dialog.confirmDialog.mockResolvedValue(true);
  forgetCallAccess();
  setActiveOrg('org-1');
  access.myAccess.mockResolvedValue(ok({ role: 'member', canManageAccess: false }));
  api.listEntries.mockResolvedValue(ok({ entries: [entry({}), mine] }));
  api.entryChanges.mockResolvedValue(ok(changes));
});
afterEach(() => { cleanup(); setActiveOrg(null); });

describe('stand-up notes view', () => {
  it('shows skeleton rows while loading, never a spinner, then my form, the others and what changed on the tickets', async () => {
    api.listEntries.mockReturnValue(new Promise(() => undefined));
    await open();
    expect(q('[role="status"][aria-label="Loading stand-up notes"]')).not.toBeNull();
    expect(qa('[data-skeleton]').length).toBeGreaterThanOrEqual(3);
    cleanup();
    api.listEntries.mockResolvedValue(ok({ entries: [entry({}), mine] }));
    await open();
    expect(q('[aria-label="Loading stand-up notes"]')).toBeNull();
    expect(field('Done').value).toBe('Webhook tests');
    const card = must(qa('section[aria-label="Stand-up notes"] > ul > li')[0]);
    expect(card.textContent).toContain('Asha R.');
    expect(card.textContent).toContain('Doing: PAY-44 schema');
    expect(card.textContent).toContain('Changed since Tue (as recorded on the tickets)');
    expect(card.textContent).toContain('PAY-38 Review: In Progress to Done');
    expect(qa('section[aria-label="Stand-up notes"] > ul > li')).toHaveLength(1); // my note is the form, not a second card
  });

  it('says there are no notes yet and keeps my form open, with nobody listed', async () => {
    api.listEntries.mockResolvedValue(ok({ entries: [] }));
    await open();
    expect(q('section[aria-label="Stand-up notes"]')?.textContent).toContain('No notes for this day yet.');
    expect(field('Done').value).toBe('');
    expect(byText<HTMLButtonElement>('button', 'Save')?.disabled).toBe(true);
  });

  it('names a person with no status changes and lists who has not written yet', async () => {
    api.entryChanges.mockResolvedValue(ok({ since: '2026-12-08', people: [] }));
    await open([{ id: 'u2', name: 'Asha R.' }, { id: 'u3', name: 'Tom W.' }, { id: 'u4', name: 'Mei L.' }]);
    expect(q('section[aria-label="Stand-up notes"] > ul > li')?.textContent).toContain('No status changes');
    expect(q('section[aria-label="Stand-up notes"]')?.textContent).toContain('Not written yet: Mei L., Tom W.');
  });

  it('shows the error with Retry, keeps what I typed, and loads again on Retry', async () => {
    api.listEntries.mockResolvedValue(fail(500));
    await open();
    expect(q('[role="alert"]')?.textContent).toContain('Stand-up notes could not be loaded.');
    await typeInto(field('Doing'), 'Draft kept');
    expect(byText<HTMLButtonElement>('button', 'Save')?.disabled).toBe(true); // nothing is sent before the notes have loaded
    api.listEntries.mockResolvedValue(ok({ entries: [] }));
    await click(byText('button', 'Retry'));
    await settle(40);
    expect(field('Doing').value).toBe('Draft kept');
    expect(q('[role="alert"]')).toBeNull();
  });

  it('saves with the version I read, shows Saving then Saved at the time, and offers Delete after a confirm', async () => {
    api.saveMyEntry.mockResolvedValue(ok({ ...mine, doing: 'More', version: 2 }));
    api.deleteMyEntry.mockResolvedValue(ok(undefined));
    await open();
    await typeInto(field('Doing'), '  More  ');
    await click(byText('button', 'Save'));
    await settle(20);
    expect(api.saveMyEntry).toHaveBeenCalledWith('org-1', { scopeType: 'space', scopeId: 'space:6' }, '2026-12-09', { done: 'Webhook tests', doing: 'More', blockers: '' }, 1);
    expect(q('[aria-label="My entry"]')?.textContent).toContain('Saved at 09:42');
    await click(byText('button', 'Delete'));
    await settle(20);
    expect(dialog.confirmDialog).toHaveBeenCalled();
    expect(api.deleteMyEntry).toHaveBeenCalledWith('org-1', { scopeType: 'space', scopeId: 'space:6' }, '2026-12-09', 2);
    expect(byText('button', 'Delete')).toBeUndefined();
    expect(field('Done').value).toBe('');
  });

  it('does not delete when the confirm is declined, and refuses an empty or too long note before sending', async () => {
    dialog.confirmDialog.mockResolvedValue(false);
    await open();
    await click(byText('button', 'Delete'));
    expect(api.deleteMyEntry).not.toHaveBeenCalled();
    await typeInto(field('Done'), 'x'.repeat(2001));
    expect(q('[aria-label="My entry"] [role="alert"]')?.textContent).toContain('at most 2000');
    expect(byText<HTMLButtonElement>('button', 'Save')?.disabled).toBe(true);
    await typeInto(field('Done'), '   ');
    await typeInto(field('Doing'), '');
    expect(q('[aria-label="My entry"] [role="alert"]')?.textContent).toContain('at least one');
    expect(api.saveMyEntry).not.toHaveBeenCalled();
  });

  it('shows the conflict and loads the newer note on request', async () => {
    api.saveMyEntry.mockResolvedValue(fail(409));
    await open();
    await typeInto(field('Doing'), 'Mine');
    await click(byText('button', 'Save'));
    await settle(20);
    expect(q('[aria-label="My entry"]')?.textContent).toContain('This note was changed in another window.');
    api.listEntries.mockResolvedValue(ok({ entries: [{ ...mine, doing: 'Theirs', version: 2 }] }));
    await click(byText('button', 'Load the newer one'));
    await settle(40);
    expect(field('Doing').value).toBe('Theirs');
    expect(q('[aria-label="My entry"]')?.textContent).not.toContain('changed in another window');
  });

  it('shows a save failure message and, on a 403, turns into the read-only view without the form', async () => {
    api.saveMyEntry.mockResolvedValue(fail(500, 'Could not save.'));
    await open();
    await typeInto(field('Doing'), 'Mine');
    await click(byText('button', 'Save'));
    await settle(20);
    expect(q('[aria-label="My entry"] [role="alert"]')?.textContent).toBe('Could not save.');
    api.saveMyEntry.mockResolvedValue(fail(403));
    await click(byText('button', 'Save'));
    await settle(20);
    expect(q('[aria-label="My entry"]')).toBeNull();
    expect(q('section[aria-label="Stand-up notes"]')?.textContent).toContain('You can read these notes but not write them.');
  });

  it('is read-only for a Guest: every entry is listed, mine included, and there is no form', async () => {
    access.myAccess.mockResolvedValue(ok({ role: 'guest', canManageAccess: false }));
    await open();
    expect(q('[aria-label="My entry"]')).toBeNull();
    expect(qa('section[aria-label="Stand-up notes"] > ul > li')).toHaveLength(2);
    expect(q('section[aria-label="Stand-up notes"]')?.textContent).toContain('You can read these notes but not write them.');
  });

  it('moves between days, drops the form past yesterday, and goes back to today', async () => {
    await open();
    const day = () => q('fieldset[aria-label="Day"]')?.textContent ?? '';
    expect(day()).toContain('Wed 9 Dec');
    expect(q<HTMLButtonElement>('button[aria-label="Next day"]')?.disabled).toBe(true);
    await click(q('button[aria-label="Previous day"]'));
    await settle(20);
    expect(day()).toContain('Tue 8 Dec');
    expect(api.listEntries).toHaveBeenLastCalledWith('org-1', { scopeType: 'space', scopeId: 'space:6' }, '2026-12-08');
    expect(q('[aria-label="My entry"]')).not.toBeNull();
    await click(q('button[aria-label="Previous day"]'));
    await settle(20);
    expect(q('[aria-label="My entry"]')).toBeNull();
    expect(q('section[aria-label="Stand-up notes"]')?.textContent).toContain('Notes can be changed until the end of the next day.');
    await click(byText('button', 'Today'));
    await settle(20);
    expect(day()).toContain('Wed 9 Dec');
    expect(q('[aria-label="My entry"]')).not.toBeNull();
  });

  it('shows text as text: markup in a note is not turned into elements', async () => {
    api.listEntries.mockResolvedValue(ok({ entries: [entry({ done: '<img src=x onerror=alert(1)><b>bold</b>' })] }));
    await open();
    expect(q('section[aria-label="Stand-up notes"] > ul > li')?.textContent).toContain('<img src=x onerror=alert(1)><b>bold</b>');
    expect(q('section[aria-label="Stand-up notes"] > ul > li img, ul > li b')).toBeNull();
  });

  it('says the changes could not be loaded without hiding the notes', async () => {
    api.entryChanges.mockResolvedValue(fail(500));
    await open();
    expect(q('section[aria-label="Stand-up notes"] > ul > li')?.textContent).toContain('Changes could not be loaded.');
    expect(q('section[aria-label="Stand-up notes"] > ul > li')?.textContent).toContain('PAY-38 review');
  });
});
