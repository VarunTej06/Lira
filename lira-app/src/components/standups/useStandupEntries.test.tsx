import { act, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIVE_EVENT } from '../../services/hostedLive';
import { cleanup, mount, settle } from '../../test/render';
import { saveStatusText, useStandupEntries } from './useStandupEntries';

const api = vi.hoisted(() => ({ listEntries: vi.fn(), entryChanges: vi.fn(), saveMyEntry: vi.fn(), deleteMyEntry: vi.fn() }));
vi.mock('../../services/standupsApi', () => api);
vi.mock('../../utils/clock', () => ({ currentTimeMs: () => new Date(2026, 11, 9, 9, 42).getTime() }));

const ok = <T,>(data: T) => ({ ok: true as const, data });
const scope = { scopeType: 'org' as const, scopeId: '' };
const mine = { id: 'm', userId: 'u1', name: 'Me', day: '2026-12-09', done: 'a', doing: '', blockers: '', version: 1, updatedAt: '', mine: true };
type Hook = ReturnType<typeof useStandupEntries>;
const seen: { now?: Hook } = {};
function Probe({ day }: { day: string }) {
  const h = useStandupEntries('org-1', scope, day);
  useEffect(() => { seen.now = h; });
  return null;
}
const hook = () => { if (!seen.now) throw new Error('not mounted'); return seen.now; };

beforeEach(() => {
  api.listEntries.mockResolvedValue(ok({ entries: [mine] }));
  api.entryChanges.mockResolvedValue(ok({ since: '2026-12-08', people: [] }));
});
afterEach(() => { cleanup(); vi.resetAllMocks(); seen.now = undefined; });

describe('useStandupEntries', () => {
  it('loads the notes and the changes for the scope and day, and again when the server says stand-ups changed', async () => {
    mount(<Probe day="2026-12-09" />);
    await settle();
    expect(hook().load).toEqual({ state: 'ready', entries: [mine] });
    expect(api.listEntries).toHaveBeenCalledWith('org-1', scope, '2026-12-09');
    act(() => { window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: 'standup' })); });
    await settle();
    expect(api.listEntries).toHaveBeenCalledTimes(2);
    act(() => { window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: 'ticket' })); });
    await settle();
    expect(api.listEntries).toHaveBeenCalledTimes(2);
  });

  it('shows the error, then loads again on retry', async () => {
    api.listEntries.mockResolvedValue({ ok: false, status: 0, message: 'x' });
    mount(<Probe day="2026-12-09" />);
    await settle();
    expect(hook().load).toEqual({ state: 'error', message: 'Stand-up notes could not be loaded.' });
    api.listEntries.mockResolvedValue(ok({ entries: [] }));
    act(() => hook().retry());
    await settle();
    expect(hook().load).toEqual({ state: 'ready', entries: [] });
  });

  it('keeps the notes when only the changes fail', async () => {
    api.entryChanges.mockResolvedValue({ ok: false, status: 500, message: 'x' });
    mount(<Probe day="2026-12-09" />);
    await settle();
    expect(hook().load.state).toBe('ready');
    expect(hook().changes).toEqual({ state: 'error' });
  });

  it('saves with the version, replaces my note, and reports 409 as a conflict and 403 as read-only', async () => {
    mount(<Probe day="2026-12-09" />);
    await settle();
    api.saveMyEntry.mockResolvedValueOnce(ok({ ...mine, done: 'b', version: 2, mine: false }));
    await act(async () => { await hook().submit({ done: ' b ', doing: '', blockers: '' }, mine); });
    expect(api.saveMyEntry).toHaveBeenCalledWith('org-1', scope, '2026-12-09', { done: 'b', doing: '', blockers: '' }, 1);
    expect(hook().save).toEqual({ kind: 'saved', at: '09:42' });
    expect(hook().load).toEqual({ state: 'ready', entries: [{ ...mine, done: 'b', version: 2 }] });
    api.saveMyEntry.mockResolvedValueOnce({ ok: false, status: 409, message: 'x' });
    await act(async () => { await hook().submit({ done: 'c', doing: '', blockers: '' }, mine); });
    expect(hook().save).toEqual({ kind: 'conflict' });
    api.saveMyEntry.mockResolvedValueOnce({ ok: false, status: 403, message: 'x' });
    await act(async () => { await hook().submit({ done: 'c', doing: '', blockers: '' }, mine); });
    expect(hook().readOnly).toBe(true);
  });

  it('deletes with the version and removes my note, and a failed delete keeps it with the message', async () => {
    mount(<Probe day="2026-12-09" />);
    await settle();
    api.deleteMyEntry.mockResolvedValueOnce({ ok: false, status: 500, message: 'Nope.' });
    await act(async () => { await hook().remove(mine); });
    expect(hook().save).toEqual({ kind: 'error', message: 'Nope.' });
    expect(hook().load).toEqual({ state: 'ready', entries: [mine] });
    api.deleteMyEntry.mockResolvedValueOnce(ok(undefined));
    await act(async () => { await hook().remove(mine); });
    expect(api.deleteMyEntry).toHaveBeenLastCalledWith('org-1', scope, '2026-12-09', 1);
    expect(hook().load).toEqual({ state: 'ready', entries: [] });
  });

  it('ignores a save that finishes after the day was changed', async () => {
    const view = mount(<Probe day="2026-12-09" />);
    await settle();
    let finish: (v: unknown) => void = () => undefined;
    api.saveMyEntry.mockReturnValueOnce(new Promise(r => { finish = r; }));
    api.listEntries.mockResolvedValue(ok({ entries: [] }));
    let pending: Promise<void> = Promise.resolve();
    act(() => { pending = hook().submit({ done: 'x', doing: '', blockers: '' }, undefined); });
    view.rerender(<Probe day="2026-12-08" />);
    await settle();
    await act(async () => { finish(ok({ ...mine, day: '2026-12-09' })); await pending; });
    expect(hook().load).toEqual({ state: 'ready', entries: [] });
    expect(hook().save).toEqual({ kind: 'idle' });
  });
});

describe('the words beside Save', () => {
  it('say Saving, the time of the last save, and nothing when idle, failed or in conflict', () => {
    expect(saveStatusText({ kind: 'saving' })).toBe('Saving');
    expect(saveStatusText({ kind: 'saved', at: '09:42' })).toBe('Saved at 09:42');
    expect(saveStatusText({ kind: 'idle' })).toBe('');
    expect(saveStatusText({ kind: 'error', message: 'x' })).toBe('');
    expect(saveStatusText({ kind: 'conflict' })).toBe('');
  });
});
