import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../db/db';
import type { Issue } from '../../types/issue';
import { byText, choose, cleanup, click, mount, q, settle, typeInto } from '../../test/render';
import { completeSprint, getSprintMeta, setSprintMeta } from '../../utils/sprintUtils';
import { must } from '../../utils/must';

const celebrate = vi.hoisted(() => vi.fn());
vi.mock('../../utils/celebrate', () => ({ celebrate }));

vi.mock('../../utils/sprintUtils', async importOriginal => {
  const actual = await importOriginal<typeof import('../../utils/sprintUtils')>();
  return { ...actual, completeSprint: vi.fn(actual.completeSprint) };
});

import { CloseSprintModal } from './CloseSprintModal';

const KEYS = ['2026-10', '2026-11', '2026-12', '2027-01'];
let n = 500;
const t = (status: string, over: Partial<Issue> = {}) => ({
  id: ++n, key: `CL-${n}`, title: `Close ${n}`, status, sprint: '2026-11', type: 'task', spaceId: 1, createdAt: new Date(2026, 10, 1), updatedAt: new Date(2026, 10, 1), activity: [], ...over,
}) as unknown as Issue;

beforeEach(async () => {
  localStorage.clear();
  celebrate.mockClear();
  await db.issues.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 30, 10, 0, 0));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

async function show(list: Issue[], over: Partial<Parameters<typeof CloseSprintModal>[0]> = {}) {
  await db.issues.bulkAdd(list);
  const cb = { onClose: vi.fn(), onSaved: vi.fn() };
  mount(<CloseSprintModal isOpen sprint="2026-11" scope="all" list={list} keys={KEYS} {...cb} {...over} />);
  await settle();
  return cb;
}
const field = (id: string) => must(q<HTMLTextAreaElement>(`#${id}`));

describe('CloseSprintModal', () => {
  it('stays open and says nothing about closing when the close was refused (error: the server told the person why)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(completeSprint).mockRejectedValueOnce(new Error('The sprint was not closed.'));
    const cb = await show([t('done'), t('todo')]);
    await click(byText('button', 'Close sprint'));
    await settle();
    expect(cb.onSaved).not.toHaveBeenCalled();
    expect(cb.onClose).not.toHaveBeenCalled();
    expect(celebrate).not.toHaveBeenCalled();
    expect(must(byText('button', 'Close sprint')).hasAttribute('disabled')).toBe(false);
  });

  it('summarises done and unfinished tickets and closes the sprint, carrying the open ones to the next', async () => {
    const open = t('todo');
    const cb = await show([t('done'), open]);
    expect(document.body.textContent).toContain('1 of 2 tickets done.');
    expect(document.body.textContent).toContain('1 unfinished ticket will be carried over.');
    await click(byText('button', 'Close sprint'));
    await settle();
    expect((await db.issues.get(must(open.id)))?.sprint).toBe('2026-12');
    expect(getSprintMeta('all', '2026-11').completedAt).toBeTruthy();
    expect(celebrate).toHaveBeenCalledWith('sprint');
    expect(cb.onSaved).toHaveBeenCalledWith('November 2026 Sprint closed · 1 unfinished ticket carried over to December 2026 Sprint');
    expect(cb.onClose).toHaveBeenCalledTimes(1);
  });

  it('carries over to the sprint that was picked', async () => {
    const open = t('inprogress');
    const cb = await show([open]);
    await choose(q<HTMLSelectElement>('select[aria-label="Carry unfinished tickets over to"]'), '2027-01');
    await click(byText('button', 'Close sprint'));
    await settle();
    expect((await db.issues.get(must(open.id)))?.sprint).toBe('2027-01');
    expect(cb.onSaved).toHaveBeenCalledWith(expect.stringContaining('carried over to January 2027 Sprint'));
  });

  it('with nothing left open it says so and offers no carry-over choice', async () => {
    const cb = await show([t('done')]);
    expect(document.body.textContent).toContain('Nothing to carry over.');
    expect(q('select[aria-label="Carry unfinished tickets over to"]')).toBeNull();
    await click(byText('button', 'Close sprint'));
    await settle();
    expect(cb.onSaved).toHaveBeenCalledWith('November 2026 Sprint closed');
  });

  it('saves the retrospective with one point per line and drops blank lines', async () => {
    const cb = await show([t('done')]);
    await typeInto(field('retro-well'), 'Pairing\n\n  Early demo  ');
    await typeInto(field('retro-didnt'), 'Late scope');
    await typeInto(field('retro-actions'), 'Freeze scope');
    await click(byText('button', 'Close sprint'));
    await settle();
    const retro = getSprintMeta('all', '2026-11').retro;
    expect(retro?.wentWell).toEqual(['Pairing', 'Early demo']);
    expect(retro?.didnt).toEqual(['Late scope']);
    expect(retro?.actions).toEqual([{ text: 'Freeze scope', done: false }]);
    expect(cb.onSaved).toHaveBeenCalledWith(expect.stringContaining('retrospective saved'));
  });

  it('an empty retrospective is not saved', async () => {
    await show([t('done')]);
    await click(byText('button', 'Close sprint'));
    await settle();
    expect(getSprintMeta('all', '2026-11').retro).toBeUndefined();
  });

  it('a closed sprint only edits its retrospective, keeps ticked actions ticked and moves nothing', async () => {
    setSprintMeta('all', '2026-11', { completedAt: '2026-11-30T09:00:00.000Z', retro: { wentWell: ['a'], didnt: [], actions: [{ text: 'Ship it', done: true }, { text: 'Old', done: false }] } });
    const open = t('todo');
    const cb = await show([open]);
    expect(document.body.textContent).toContain('Retrospective · November 2026');
    expect(q('select[aria-label="Carry unfinished tickets over to"]')).toBeNull();
    expect(field('retro-actions').value).toBe('Ship it\nOld');
    await typeInto(field('retro-actions'), 'Ship it\nNew one');
    await click(byText('button', 'Save retrospective'));
    await settle();
    expect(getSprintMeta('all', '2026-11').retro?.actions).toEqual([{ text: 'Ship it', done: true }, { text: 'New one', done: false }]);
    expect((await db.issues.get(must(open.id)))?.sprint).toBe('2026-11');
    expect(cb.onSaved).toHaveBeenCalledWith('Retrospective saved');
    expect(celebrate).not.toHaveBeenCalled();
  });

  it('Cancel closes without changing anything', async () => {
    const open = t('todo');
    const cb = await show([open]);
    await click(byText('button', 'Cancel'));
    expect(cb.onClose).toHaveBeenCalledTimes(1);
    expect(cb.onSaved).not.toHaveBeenCalled();
    expect(getSprintMeta('all', '2026-11').completedAt).toBeUndefined();
  });
});
