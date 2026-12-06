import { describe, expect, it } from 'vitest';
import { makeIssue } from '../test/factories';
import { ticketsOnSprintBoard } from './boardSprint';

const keys = (list: { key: string }[]) => list.map(i => i.key);

describe('ticketsOnSprintBoard', () => {
  const doneEpicOld = makeIssue({ id: 1, key: 'E-1', type: 'epic', sprint: '2026-11', status: 'Done' });
  const openEpicOld = makeIssue({ id: 2, key: 'E-2', type: 'epic', sprint: '2026-11', status: 'In Progress' });
  const doneEpicNow = makeIssue({ id: 3, key: 'E-3', type: 'epic', sprint: '2026-12', status: 'Done' });
  const taskNow = makeIssue({ id: 4, key: 'T-1', sprint: '2026-12' });
  const taskOld = makeIssue({ id: 5, key: 'T-2', sprint: '2026-11' });

  it('returns the list unchanged for "all"', () => {
    const all = [doneEpicOld, taskNow];
    expect(ticketsOnSprintBoard(all, 'all')).toBe(all);
  });
  it('hides a closed epic of an older sprint', () => {
    expect(keys(ticketsOnSprintBoard([doneEpicOld, taskNow], '2026-12'))).toEqual(['T-1']);
  });
  it('shows an open epic of an older sprint', () => {
    expect(keys(ticketsOnSprintBoard([openEpicOld, taskNow], '2026-12'))).toEqual(['E-2', 'T-1']);
  });
  it('shows a closed older epic when one of its tasks is in the sprint', () => {
    const child = makeIssue({ id: 6, key: 'T-3', sprint: '2026-12', parentId: 1 });
    const viaEpicId = makeIssue({ id: 7, key: 'T-4', sprint: '2026-12', epicId: 1 });
    expect(keys(ticketsOnSprintBoard([doneEpicOld, child, viaEpicId], '2026-12'))).toEqual(['E-1', 'T-3', 'T-4']);
  });
  it('shows the chosen sprint\'s own done epic', () => {
    expect(keys(ticketsOnSprintBoard([doneEpicNow], '2026-12'))).toEqual(['E-3']);
  });
  it('hides tickets of other sprints, even when they belong to a shown epic', () => {
    expect(keys(ticketsOnSprintBoard([openEpicOld, taskOld, taskNow], '2026-12'))).toEqual(['E-2', 'T-1']);
  });
  it('gives an empty list for an empty list', () => {
    expect(ticketsOnSprintBoard([], '2026-12')).toEqual([]);
  });
});
