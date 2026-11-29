import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db/db';
import { makeIssue } from '../test/factories';
import {
  addCustomSprint, completeSprint, daysElapsed, followingSprint, getDeletedSprints, getIssueSprint, getPlannedSprints, getSprintDefs,
  getSprintMeta, getSprintSpaces, moveIssuesToSprint, neighbourSprint, setSprintMeta, setSprintSpaces, sprintIncludesSpace, sprintKindLabel,
  sprintName, stampLegacySprints, deleteSprint,
} from './sprintUtils';
import { must } from './must';

beforeEach(async () => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-15T12:00:00'));
  vi.stubGlobal('fetch', async () => new Response('{}'));
  await db.issues.clear();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const add = async (o: Parameters<typeof makeIssue>[0]) => {
  const id = (await db.issues.add(makeIssue({ ...o, id: undefined }) as never)) as number;
  return must(await db.issues.get(id));
};

describe('moving tickets between sprints', () => {
  it('moves a ticket, remembers where it came from when it moves forward, and notes it in the activity', async () => {
    const t = await add({ sprint: '2026-11', status: 'inprogress' });
    expect(await moveIssuesToSprint([t], '2026-12')).toBe(1);
    const after = must(await db.issues.get(must(t.id)));
    expect(after.sprint).toBe('2026-12');
    expect(after.sprintHistory).toEqual(['2026-11']);
    expect(after.activity.at(-1)?.description).toContain('moved from');
  });

  it('skips a ticket already in the target, one with no id and one that is gone', async () => {
    const here = await add({ sprint: '2026-12' });
    const noId = makeIssue({ id: undefined, sprint: '2026-11' });
    const gone = makeIssue({ id: 99999, sprint: '2026-11' });
    expect(await moveIssuesToSprint([here, noId, gone], '2026-12')).toBe(0);
  });

  it('rolls unfinished tickets into the next sprint when it is completed and stamps the completion', async () => {
    const open = await add({ sprint: '2026-11', status: 'todo' });
    const done = await add({ sprint: '2026-11', status: 'done' });
    expect(await completeSprint([open, done], '2026-11', 1)).toBe(1);
    expect(must(await db.issues.get(must(open.id))).sprint).toBe('2026-12');
    expect(must(await db.issues.get(must(done.id))).sprint).toBe('2026-11');
    expect(getSprintMeta(1, '2026-11').completedAt).toBeTruthy();
  });

  it('gives tickets without a sprint the sprint of the month they were made, and leaves their update time alone', async () => {
    const made = new Date('2026-09-10T10:00:00');
    const legacy = await add({ sprint: undefined, createdAt: made, updatedAt: made });
    const stamped = await add({ sprint: '2026-11' });
    await stampLegacySprints();
    const after = must(await db.issues.get(must(legacy.id)));
    expect(after.sprint).toBe('2026-09');
    expect(after.updatedAt).toEqual(made);
    expect(must(await db.issues.get(must(stamped.id))).sprint).toBe('2026-11');
    await stampLegacySprints(); // nothing left to do
    expect(getIssueSprint(after)).toBe('2026-09');
  });

  it('refuses to delete the current sprint and moves nothing', async () => {
    const t = await add({ sprint: '2026-11' });
    expect(await deleteSprint('2026-11', [t])).toBe(0);
    expect(getDeletedSprints()).toEqual([]);
  });

  it('forgets a custom sprint, its definition and its goal when it is deleted', async () => {
    const key = must(addCustomSprint({ start: '2026-12-01', kind: 'weekly' }));
    setSprintMeta(1, key, { goal: 'Ship' });
    const t = await add({ sprint: key });
    expect(await deleteSprint(key, [t])).toBe(1);
    expect(getSprintDefs()[key]).toBeUndefined();
    expect(getSprintMeta(1, key)).toEqual({});
    expect(getPlannedSprints()).not.toContain(key);
  });
});

describe('sprint spaces and names', () => {
  it('lets every space take part until some are chosen, and goes back to all when the choice is cleared', () => {
    expect(getSprintSpaces('2026-11')).toBeNull();
    expect(sprintIncludesSpace('2026-11', 5)).toBe(true);
    setSprintSpaces('2026-11', [3, 1, 3]);
    expect(getSprintSpaces('2026-11')).toEqual([1, 3]);
    expect(sprintIncludesSpace('2026-11', 2)).toBe(false);
    setSprintSpaces('2026-11', null);
    expect(getSprintSpaces('2026-11')).toBeNull();
  });

  it('describes custom sprints by their length and name', () => {
    const weekly = must(addCustomSprint({ start: '2026-12-07', kind: 'weekly', name: '  Crunch ' }));
    const two = must(addCustomSprint({ start: '2026-12-14', kind: 'biweekly' }));
    const ten = must(addCustomSprint({ start: '2027-01-04', kind: 'days', days: 10 }));
    expect([weekly, two, ten].map(sprintKindLabel)).toEqual(['Weekly', 'Bi-weekly', '10 days']);
    expect(sprintKindLabel('2026-11')).toBe('Monthly');
    expect(sprintName(weekly)).toBe('Crunch');
    expect(sprintName(two)).toMatch(/^Sprint /);
  });

  it('refuses a custom sprint that overlaps another', () => {
    must(addCustomSprint({ start: '2026-12-07', kind: 'weekly' }));
    expect(addCustomSprint({ start: '2026-12-10', kind: 'weekly' })).toBeNull();
  });

  it('finds the sprint after a custom one among the ones that exist, or the month after it ends', () => {
    const a = must(addCustomSprint({ start: '2026-12-07', kind: 'weekly' }));
    const b = must(addCustomSprint({ start: '2026-12-20', kind: 'weekly' }));
    expect(followingSprint(a, [a, b])).toBe(b);
    expect(followingSprint(b, [a, b])).toBe('2027-01');
    expect(followingSprint('2026-11', [])).toBe('2026-12');
    expect(neighbourSprint('2026-11', ['2026-10', '2026-11', '2026-12'], 1)).toBe('2026-12');
    expect(neighbourSprint('2026-12', ['2026-11', '2026-12'], 1)).toBe('2026-12');
  });

  it('counts the days gone by: none before, all after, and today included while it runs', () => {
    expect(daysElapsed('2026-12')).toBe(0);
    expect(daysElapsed('2026-10')).toBe(31);
    expect(daysElapsed('2026-11')).toBe(15);
  });

  it('ignores damaged saved sprint data', () => {
    localStorage.setItem('lira_sprint_defs', '[1,2]');
    expect(getSprintDefs()).toEqual({});
    localStorage.setItem('lira_sprint_defs', '{broken');
    expect(getSprintDefs()).toEqual({});
    localStorage.setItem('lira_sprint_meta', 'nope');
    expect(getSprintMeta('all', '2026-11')).toEqual({});
    localStorage.setItem('lira_planned_sprints', 'nope');
    expect(getPlannedSprints()).toEqual([]);
    localStorage.setItem('lira_deleted_sprints', 'nope');
    expect(getDeletedSprints()).toEqual([]);
  });
});
