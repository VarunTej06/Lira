import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';

const svc = vi.hoisted(() => ({
  ensure: vi.fn(),
  list: [] as unknown[],
  fail: vi.fn(() => () => {}),
}));
vi.mock('../../services/roadmapEpics', () => ({ ensureEpics: svc.ensure }));
vi.mock('../../hooks/useRoadmaps', () => ({ readRoadmaps: () => svc.list }));
vi.mock('../../utils/reportError', () => ({ reportError: svc.fail }));

import { useEnsureEpics, type Notice } from './useEnsureEpics';
import type { Roadmap, RoadmapItem } from '../../utils/roadmapUtils';
import { makeIssue, makeSpace } from '../../test/factories';
import { cleanup, wait } from '../../test/render';
import { hookResult } from '../board/hookProbe';

afterEach(cleanup);
beforeEach(() => { svc.ensure.mockReset(); svc.fail.mockClear(); svc.list = []; });

const it1 = (over: Partial<RoadmapItem> = {}): RoadmapItem => ({ id: 'i1', title: 'A', lane: 'Core', status: 'planned', start: '2026-11-01', end: '2026-11-05', progress: 0, deps: [], children: [], ...over });
const rm = (items: RoadmapItem[]): Roadmap => ({ id: 'r', name: 'Plan', spaceKey: 'TST', lanes: ['Core'], items, milestones: [], createdAt: '2026-10-01T00:00:00.000Z' }) as Roadmap;
const space = makeSpace({ id: 1, key: 'TST', name: 'Test space' });

async function run(roadmap: Roadmap | undefined, issues = [makeIssue({ type: 'epic', key: 'TST-1' })], spaces = [space]) {
  const update = vi.fn();
  let notice: Notice = null;
  const setNotice = vi.fn((v: Notice | ((p: Notice) => Notice)) => { notice = typeof v === 'function' ? v(notice) : v; });
  hookResult(() => useEnsureEpics(roadmap, spaces, issues, spaces[0], update, setNotice));
  await act(async () => { await wait(10); });
  return { update, setNotice, notice: () => notice };
}

describe('useEnsureEpics', () => {
  it('does nothing when every item already has its epic', async () => {
    const r = await run(rm([it1({ epicKey: 'TST-1' })]));
    expect(svc.ensure).not.toHaveBeenCalled();
    expect(r.setNotice).not.toHaveBeenCalled();
  });

  it('does nothing without a roadmap or without spaces', async () => {
    await run(undefined);
    await run(rm([it1()]), [], []);
    expect(svc.ensure).not.toHaveBeenCalled();
  });

  it('creates the missing epic, saves its key on the item and says what it made', async () => {
    const item = it1();
    svc.ensure.mockResolvedValue({ items: [{ ...item, epicKey: 'TST-7' }], created: ['TST-7'], tasks: [] });
    const r = await run(rm([item]));
    expect(r.update).toHaveBeenCalledTimes(1);
    const next = r.update.mock.calls[0][1](rm([item]));
    expect(next.items[0].epicKey).toBe('TST-7');
    expect(r.notice()).toEqual({ tone: 'info', text: 'Created 1 epic (TST-7) in Test space. They are in the Backlog.' });
  });

  it('names the range of several epics and the checklist tasks', async () => {
    const a = it1(), b = it1({ id: 'i2', children: [{ id: 'c', title: 'x', done: false }] });
    svc.ensure.mockResolvedValue({ items: [a, b], created: ['TST-7', 'TST-8'], tasks: ['TST-9'] });
    const r = await run(rm([a, b]));
    expect(r.notice()?.text).toBe('Created 2 epics (TST-7 to TST-8) and 1 checklist task in Test space. They are in the Backlog.');
  });

  it('creates checklist tasks for an item whose task was deleted', async () => {
    const item = it1({ epicKey: 'TST-1', taskKey: 'TST-2', children: [{ id: 'c', title: 'x', done: false }] });
    svc.ensure.mockResolvedValue({ items: [item], created: [], tasks: ['TST-5', 'TST-6'] });
    const r = await run(rm([item]), [makeIssue({ type: 'epic', key: 'TST-1' }), makeIssue({ key: 'TST-3' })]);
    expect(r.notice()?.text).toContain('2 checklist tasks');
  });

  it('reports the reason when epics cannot be created, and changes nothing', async () => {
    svc.ensure.mockResolvedValue({ items: [], created: [], tasks: [], error: 'This roadmap has no space, so epics could not be created.' });
    const r = await run(rm([it1()]));
    expect(r.notice()).toEqual({ tone: 'error', text: 'This roadmap has no space, so epics could not be created.' });
    expect(r.update).not.toHaveBeenCalled();
  });

  it('says nothing when nothing was created', async () => {
    svc.ensure.mockResolvedValue({ items: [], created: [], tasks: [] });
    const r = await run(rm([it1()]));
    expect(r.setNotice).not.toHaveBeenCalled();
  });

  it('tells the person and logs when creating fails', async () => {
    svc.ensure.mockRejectedValue(new Error('db down'));
    const r = await run(rm([it1()]));
    expect(r.notice()).toEqual({ tone: 'error', text: 'Could not create the epics. Try again.' });
    expect(svc.fail).toHaveBeenCalledWith('create the roadmap epics');
  });

  it('works from the saved copy of the roadmap, never a stale one', async () => {
    const stale = it1(), saved = it1({ epicKey: 'TST-4' });
    svc.list = [rm([saved])];
    svc.ensure.mockResolvedValue({ items: [saved], created: [], tasks: [] });
    await run(rm([stale]));
    expect(svc.ensure.mock.calls[0][0].items[0].epicKey).toBe('TST-4');
  });
});
