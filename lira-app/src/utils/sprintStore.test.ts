import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getDeletedSprints, getPlannedSprints, getSprintDefs, getSprintMeta, isCustomSprint, removeSprint, saveCustomSprint, savePlannedSprint, setSprintMeta,
  SPRINTS_EVENT,
} from './sprintStore';

beforeEach(() => { localStorage.clear(); });

describe('sprint details in the local edition', () => {
  it('keeps a goal under its space and sprint, and merges later changes into it', () => {
    setSprintMeta(3, '2026-12', { goal: 'Ship' });
    setSprintMeta(3, '2026-12', { capacity: 20 });
    expect(getSprintMeta(3, '2026-12')).toEqual({ goal: 'Ship', capacity: 20 });
    expect(getSprintMeta('all', '2026-12')).toEqual({});
    expect(JSON.parse(localStorage.getItem('lira_sprint_meta') ?? '{}')).toHaveProperty(['3:2026-12']);
  });

  it('plans a month once, sorted, and tells the screens', () => {
    const heard = vi.fn(); window.addEventListener(SPRINTS_EVENT, heard);
    savePlannedSprint('2027-02'); savePlannedSprint('2027-01'); savePlannedSprint('2027-02');
    expect(getPlannedSprints()).toEqual(['2027-01', '2027-02']);
    expect(heard).toHaveBeenCalled();
    window.removeEventListener(SPRINTS_EVENT, heard);
  });

  it('brings a deleted sprint back when it is made again', async () => {
    savePlannedSprint('2027-01');
    await removeSprint('2027-01');
    expect(getDeletedSprints()).toEqual(['2027-01']);
    expect(getPlannedSprints()).toEqual([]);
    savePlannedSprint('2027-01');
    expect(getDeletedSprints()).toEqual([]);
  });

  it('removes a sprint\'s goal in every space and its definition', async () => {
    saveCustomSprint({ start: '2027-01-04', end: '2027-01-10', kind: 'weekly' });
    setSprintMeta(1, '2027-01-04', { goal: 'a' }); setSprintMeta('all', '2027-01-04', { goal: 'b' }); setSprintMeta('all', '2027-02', { goal: 'keep' });
    expect(await removeSprint('2027-01-04')).toBe(true);
    expect(getSprintDefs()).toEqual({});
    expect(getSprintMeta(1, '2027-01-04')).toEqual({});
    expect(getSprintMeta('all', '2027-02')).toEqual({ goal: 'keep' });
  });

  it('ignores stored values that are damaged or of the wrong shape (error and edge cases)', () => {
    localStorage.setItem('lira_sprint_meta', '{not json');
    localStorage.setItem('lira_planned_sprints', '"2026-12"');
    localStorage.setItem('lira_deleted_sprints', '["2026-12","nope",5]');
    localStorage.setItem('lira_sprint_defs', '[1]');
    expect(getSprintMeta('all', '2026-12')).toEqual({});
    expect(getPlannedSprints()).toEqual([]);
    expect(getDeletedSprints()).toEqual(['2026-12']);
    expect(getSprintDefs()).toEqual({});
    localStorage.setItem('lira_sprint_defs', JSON.stringify({ '2026-12-01': { start: '2026-12-01', end: 'bad', kind: 'weekly' }, '2026-12': { end: '2026-12-09' } }));
    expect(getSprintDefs()).toEqual({});
  });

  it('knows a custom sprint by its day key', () => {
    expect(isCustomSprint('2026-12-07')).toBe(true);
    expect(isCustomSprint('2026-12')).toBe(false);
  });
});
