import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addCustomSprint, addPlannedSprint, allSprintKeys, completeSprint, deleteSprint, getIssueSprint, getPlannedSprints, getSprintDefs, getSprintMeta, getSprintSpaces,
  setSprintMeta, setSprintSpaces,
} from './sprintUtils';
import { makeIssue } from '../test/factories';

const hosted = vi.hoisted(() => ({
  meta: vi.fn(() => ({ goal: 'Server goal' })), planned: vi.fn(() => ['2026-12']), deleted: vi.fn(() => []), defs: vi.fn(() => ({})),
  patch: vi.fn(async () => true), remove: vi.fn(async () => true), close: vi.fn<() => Promise<number | null>>(async () => 2),
}));
vi.mock('./edition', () => ({ isHosted: () => true }));
vi.mock('../services/hostedSprints', () => ({
  SPRINTS_EVENT: 'lira-sprints-changed', hostedMeta: hosted.meta, hostedPlanned: hosted.planned, hostedDeleted: hosted.deleted, hostedDefs: hosted.defs,
  refreshHostedSprints: vi.fn(), patchSprint: hosted.patch, deleteHostedSprint: hosted.remove, closeHostedSprint: hosted.close,
}));

beforeEach(() => { Object.values(hosted).forEach(f => { f.mockClear(); }); localStorage.clear(); hosted.remove.mockResolvedValue(true); hosted.close.mockResolvedValue(2); });

describe('sprints in the hosted edition', () => {
  it('reads from the server\'s copy and never from the browser', () => {
    localStorage.setItem('lira_sprint_meta', '{"all:2026-12":{"goal":"browser"}}');
    expect(getSprintMeta('all', '2026-12')).toEqual({ goal: 'Server goal' });
    expect(getPlannedSprints()).toEqual(['2026-12']);
    expect(getSprintDefs()).toEqual({});
  });

  it('sends a goal, clears a field with null, and never sends the closed time', () => {
    setSprintMeta(4, '2026-12', { goal: 'Ship', capacity: undefined, completedAt: '2026-12-31T00:00:00Z' });
    expect(hosted.patch).toHaveBeenCalledWith(4, '2026-12', { goal: 'Ship', capacity: null });
    setSprintSpaces('2026-12', [3, 1, 3]);
    expect(hosted.patch).toHaveBeenLastCalledWith('all', '2026-12', { spaceIds: [1, 3] });
    setSprintSpaces('2026-12', null);
    expect(hosted.patch).toHaveBeenLastCalledWith('all', '2026-12', { spaceIds: null });
    expect(localStorage.getItem('lira_sprint_meta')).toBeNull();
  });

  it('sends nothing when the only thing set is the closed time (edge case)', () => {
    setSprintMeta('all', '2026-12', { completedAt: '2026-12-31T00:00:00Z' });
    expect(hosted.patch).not.toHaveBeenCalled();
  });

  it('plans a month and makes a custom sprint as one change each', () => {
    addPlannedSprint('2027-01');
    expect(hosted.patch).toHaveBeenCalledWith('all', '2027-01', { planned: true });
    expect(addCustomSprint({ start: '2027-01-04', kind: 'weekly', name: ' Sprint A ' })).toBe('2027-01-04');
    expect(hosted.patch).toHaveBeenLastCalledWith('all', '2027-01-04', { def: { end: '2027-01-10', kind: 'weekly', name: 'Sprint A' } });
    expect(localStorage.getItem('lira_planned_sprints')).toBeNull();
  });

  it('lists the spaces from the server\'s details', () => {
    hosted.meta.mockReturnValueOnce({ spaceIds: [2] } as never);
    expect(getSprintSpaces('2026-12')).toEqual([2]);
  });

  it('lists a hosted account\'s sprints only from the plan and the tickets', () => {
    expect(allSprintKeys([])).toEqual(['2026-12']);
  });

  it('closes through the server without moving any ticket from the browser', async () => {
    const moved = await completeSprint([makeIssue({ id: 1, status: 'todo' })], '2026-12', 'all', '2027-01');
    expect(moved).toBe(2);
    expect(hosted.close).toHaveBeenCalledWith('all', '2026-12', '2027-01', undefined);
    expect(hosted.patch).not.toHaveBeenCalled();
  });

  it('throws when the server refused the close, so nothing is reported as closed (error)', async () => {
    hosted.close.mockResolvedValueOnce(null);
    await expect(completeSprint([], '2026-12', 'all', '2027-01')).rejects.toThrow('not closed');
  });

  it('deletes through the server first, and moves nothing when it is refused (error)', async () => {
    hosted.remove.mockResolvedValueOnce(false);
    expect(await deleteSprint('2026-10', [makeIssue({ id: 1, sprint: '2026-10' })])).toBe(0);
    expect(hosted.remove).toHaveBeenCalledWith('2026-10');
  });

  it('sends the retrospective with the close, so the server keeps it in the same step', async () => {
    const retro = { wentWell: ['a'], didnt: [], actions: [{ text: 'b', done: false }] };
    await completeSprint([], '2026-12', 'all', '2027-01', retro);
    expect(hosted.close).toHaveBeenCalledWith('all', '2026-12', '2027-01', retro);
  });

  it('puts a ticket without a sprint in its UTC month, as the server does', () => {
    const justAfterLocalMidnight = new Date('2026-12-01T00:30:00+05:30');
    expect(getIssueSprint(makeIssue({ sprint: undefined, createdAt: justAfterLocalMidnight }))).toBe('2026-11');
  });
});
