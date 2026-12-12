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
const changes = { since: '2026-12-08', people: [{ userId: 'u2', name: 'Asha R.', changes: [{ key: 'PAY-38', title: 'Review', from: 'inprogress', to: 'done', at: '2026-12-08T10:00:00Z' }, { key: 'PAY-40', title: 'Docs', from: 'in-review', to: 'review', at: '2026-12-08T11:00:00Z' }] }] };
const scope = { type: 'space' as const, id: 'space:6', name: 'Payments' };

const open = async (expected?: { id: string; name: string }[]) => { mount(<StandupNotes scope={scope} expected={expected} />); await settle(40); };
const edit = async () => { await click(byText('button', 'Edit')); await settle(20); };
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
  it('shows skeleton rows while loading, never a spinner, then my compact note first and the others with what changed on the tickets', async () => {
    api.listEntries.mockReturnValue(new Promise(() => undefined));
    await open();
    expect(q('[role="status"][aria-label="Loading stand-up notes"]')).not.toBeNull();
    expect(qa('[data-skeleton]').length).toBeGreaterThanOrEqual(3);
    cleanup();
    api.listEntries.mockResolvedValue(ok({ entries: [entry({}), mine] }));
    await open();
    expect(q('[aria-label="Loading stand-up notes"]')).toBeNull();
    expect(q('[aria-label="My entry"]')).toBeNull(); // my note is a card, the form opens with Edit
    const cards = qa('section[aria-label="Stand-up notes"] > ul > li');
    expect(cards).toHaveLength(2);
    expect(must(cards[0]).textContent).toContain('You');
    expect(must(cards[0]).textContent).toContain('Done: Webhook tests');
    expect(byText('button', 'Edit')).toBeDefined();
    const card = must(cards[1]);
    expect(card.textContent).toContain('Asha R.');
    expect(card.textContent).toContain('AR'); // the round initials badge
    expect(card.textContent).toContain('Doing: PAY-44 schema');
    expect(card.textContent).toContain('PAY-38 Review');
  });

  it('says once, above the list, what the moves are recorded from, and writes each move as two status chips with "to" for a screen reader', async () => {
    await open();
    const section = must(q('section[aria-label="Stand-up notes"]'));
    expect(section.textContent?.match(/Changed since Tue \(as recorded on the tickets\)/g)).toHaveLength(1);
    const moves = must(qa('section[aria-label="Stand-up notes"] > ul > li')[1]);
    expect(moves.textContent).toContain('In ProgresstoDone'); // the arrow is aria-hidden, "to" is read out
    expect(moves.textContent).toContain('In reviewtoReview'); // a column Lira does not know reads as words, never raw lowercase
    expect(moves.querySelectorAll('svg[aria-hidden="true"]').length).toBeGreaterThanOrEqual(2);
  });

  it('marks Blockers with the warning colour and an icon only when there is blocker text', async () => {
    api.listEntries.mockResolvedValue(ok({ entries: [entry({ blockers: 'Waiting on keys' }), entry({ id: 'e3', userId: 'u3', name: 'Tom W.' })] }));
    await open();
    const [blocked, clear] = qa('section[aria-label="Stand-up notes"] > ul > li');
    const label = must(byText('dt', /Blockers/, must(blocked)));
    expect(label.className).toContain('text-amber-700');
    expect(label.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(must(blocked).textContent).toContain('Blockers: Waiting on keys');
    expect(must(clear).textContent).not.toContain('Blockers');
  });

  it('asks me to write when others have and I have not, and opens the form with Write, Cancel going back', async () => {
    api.listEntries.mockResolvedValue(ok({ entries: [entry({})] }));
    await open();
    expect(q('[aria-label="My entry"]')).toBeNull();
    expect(q('[aria-label="Write your note"]')?.textContent).toContain('Write your note for Wed 9 Dec');
    await click(byText('button', 'Write'));
    await settle(20);
    expect(q('[aria-label="My entry"]')).not.toBeNull();
    expect(document.activeElement).toBe(field('Done'));
    await click(byText('button', 'Cancel'));
    expect(q('[aria-label="My entry"]')).toBeNull();
    expect(q('[aria-label="Write your note"]')).not.toBeNull();
  });

  it('Edit turns my note into the form, Cancel keeps what is saved, and Save returns to the compact note', async () => {
    api.saveMyEntry.mockResolvedValue(ok({ ...mine, doing: 'More', version: 2 }));
    await open();
    await edit();
    expect(field('Done').value).toBe('Webhook tests');
    expect(document.activeElement).toBe(field('Done'));
    await typeInto(field('Doing'), 'Typed then dropped');
    await click(byText('button', 'Cancel'));
    expect(q('[aria-label="My entry"]')).toBeNull();
    await edit();
    expect(field('Doing').value).toBe('PAY-44 schema'); // the draft was dropped, the saved note is back
    await typeInto(field('Doing'), '  More  ');
    await click(byText('button', 'Save'));
    await settle(20);
    expect(api.saveMyEntry).toHaveBeenCalledWith('org-1', { scopeType: 'space', scopeId: 'space:6' }, '2026-12-09', { done: 'Webhook tests', doing: 'More', blockers: '' }, 1);
    expect(q('[aria-label="My entry"]')).toBeNull();
    expect(q('section[aria-label="Stand-up notes"] > ul > li')?.textContent).toContain('Doing: More');
    expect(q('section[aria-label="Stand-up notes"] > ul > li')?.textContent).toContain('Saved at 09:42');
  });

  it('says there are no notes yet and keeps my form open, with nobody listed', async () => {
    api.listEntries.mockResolvedValue(ok({ entries: [] }));
    await open();
    expect(q('section[aria-label="Stand-up notes"]')?.textContent).toContain('No notes for this day yet.');
    expect(field('Done').value).toBe('');
    expect(byText<HTMLButtonElement>('button', 'Save')?.disabled).toBe(true);
    expect(q('[aria-label="Write your note"]')).toBeNull(); // nobody has written: the form is open, no prompt
  });

  it('names a person with no status changes and lists who has not written yet', async () => {
    api.entryChanges.mockResolvedValue(ok({ since: '2026-12-08', people: [] }));
    await open([{ id: 'u2', name: 'Asha R.' }, { id: 'u3', name: 'Tom W.' }, { id: 'u4', name: 'Mei L.' }]);
    expect(qa('section[aria-label="Stand-up notes"] > ul > li').map(li => li.textContent).join('|')).toContain('No status changes');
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

  it('shows Saving then Saved at the time, and Delete asks first, then the note is gone for me', async () => {
    api.saveMyEntry.mockResolvedValue(ok({ ...mine, doing: 'More', version: 2 }));
    api.deleteMyEntry.mockResolvedValue(ok(undefined));
    await open();
    await edit();
    await typeInto(field('Doing'), 'More');
    await click(byText('button', 'Save'));
    await settle(20);
    await click(byText('button', 'Delete'));
    await settle(20);
    expect(dialog.confirmDialog).toHaveBeenCalled();
    expect(api.deleteMyEntry).toHaveBeenCalledWith('org-1', { scopeType: 'space', scopeId: 'space:6' }, '2026-12-09', 2);
    expect(byText('button', 'Delete')).toBeUndefined();
    expect(byText('button', 'Edit')).toBeUndefined();
    expect(q('[aria-label="Write your note"]')).not.toBeNull();
  });

  it('does not delete when the confirm is declined', async () => {
    dialog.confirmDialog.mockResolvedValue(false);
    await open();
    await click(byText('button', 'Delete'));
    expect(api.deleteMyEntry).not.toHaveBeenCalled();
    expect(byText('button', 'Edit')).toBeDefined();
  });

  it('shows why a delete failed beside my compact note and keeps the note', async () => {
    api.deleteMyEntry.mockResolvedValue(fail(500, 'Could not delete.'));
    await open();
    await click(byText('button', 'Delete'));
    await settle(20);
    expect(q('section[aria-label="Stand-up notes"] [role="alert"]')?.textContent).toBe('Could not delete.');
    expect(byText('button', 'Edit')).toBeDefined();
  });

  it('refuses an empty or too long note before sending', async () => {
    await open();
    await edit();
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
    await edit();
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

  it('keeps the form and the typed draft when the notes load with the other entries and none of mine', async () => {
    let resolve: (v: unknown) => void = () => undefined;
    api.listEntries.mockReturnValue(new Promise(r => { resolve = r; }));
    await open();
    await typeInto(field('Done'), 'Typed while loading');
    resolve(ok({ entries: [entry({})] }));
    await settle(40);
    expect(field('Done').value).toBe('Typed while loading');
    expect(q('[aria-label="Write your note"]')).toBeNull();
  });

  it('shows the Write prompt after a load with other entries when nothing was typed', async () => {
    let resolve: (v: unknown) => void = () => undefined;
    api.listEntries.mockReturnValue(new Promise(r => { resolve = r; }));
    await open();
    resolve(ok({ entries: [entry({})] }));
    await settle(40);
    expect(q('[aria-label="My entry"]')).toBeNull();
    expect(q('[aria-label="Write your note"]')).not.toBeNull();
  });

  it('shows a save failure message and, on a 403, turns into the read-only view without the form', async () => {
    api.saveMyEntry.mockResolvedValue(fail(500, 'Could not save.'));
    await open();
    await edit();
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
    expect(byText('button', 'Edit')).toBeDefined();
    await click(q('button[aria-label="Previous day"]'));
    await settle(20);
    expect(q('[aria-label="My entry"]')).toBeNull();
    expect(byText('button', 'Edit')).toBeUndefined();
    expect(q('section[aria-label="Stand-up notes"]')?.textContent).toContain('Notes can be changed until the end of the next day.');
    await click(byText('button', 'Today'));
    await settle(20);
    expect(day()).toContain('Wed 9 Dec');
    expect(byText('button', 'Edit')).toBeDefined();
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
    expect(q('section[aria-label="Stand-up notes"]')?.textContent?.match(/Changes could not be loaded\./g)).toHaveLength(1);
    expect(qa('section[aria-label="Stand-up notes"] > ul > li')[1]?.textContent).toContain('PAY-38 review');
  });
});
