import { describe, expect, it } from 'vitest';
import { countSprints, mergeSprints, readSprints, SPRINT_KEYS } from './importSprints';

const file = {
  lira_sprint_meta: { '1:2026-10': { goal: 'Ship' }, 'all:2026-10': { spaceIds: [1, 9] }, '9:2026-10': { goal: 'Gone' } },
  lira_planned_sprints: ['2026-11', 'not a month'],
  lira_deleted_sprints: ['2026-08'],
  lira_sprint_defs: { '2026-11-03': { start: '2026-11-03', end: '2026-11-16', kind: 'biweekly' }, bad: { end: 'x' } },
};
const empty = { lira_sprint_meta: null, lira_planned_sprints: null, lira_deleted_sprints: null, lira_sprint_defs: null };

describe('reading a sprints file', () => {
  it('keeps the sprint goals, planned and deleted months and custom sprints it understands', () => {
    const s = readSprints(file);
    expect(Object.keys(s.meta)).toEqual(['1:2026-10', 'all:2026-10', '9:2026-10']);
    expect(s.planned).toEqual(['2026-11']);
    expect(Object.keys(s.defs)).toEqual(['2026-11-03']);
    expect(countSprints(s)).toBe(5);
  });

  it('edge case: reads values the file kept as text, and treats anything else as empty', () => {
    const s = readSprints({ lira_planned_sprints: '["2026-12"]', lira_sprint_meta: 'not json', lira_sprint_defs: 7 });
    expect(s).toEqual({ meta: {}, planned: ['2026-12'], deleted: [], defs: {} });
  });
});

describe('merging imported sprints into the organisation', () => {
  it('moves goals to the new space numbers, drops ones for spaces not imported, and adds months and custom sprints', () => {
    const r = mergeSprints(empty, readSprints(file), new Map([[1, 41]]));
    expect(JSON.parse(r.values.lira_sprint_meta)).toEqual({ '41:2026-10': { goal: 'Ship' }, 'all:2026-10': { spaceIds: [41] } });
    expect(JSON.parse(r.values.lira_planned_sprints)).toEqual(['2026-11']);
    expect(JSON.parse(r.values.lira_deleted_sprints)).toEqual(['2026-08']);
    expect(Object.keys(JSON.parse(r.values.lira_sprint_defs))).toEqual(['2026-11-03']);
    expect(r.added).toBe(4);
    expect(Object.keys(r.values).sort()).toEqual([...SPRINT_KEYS].sort());
  });

  it('edge case: skips what the organisation already has, so importing twice adds nothing', () => {
    const once = mergeSprints(empty, readSprints(file), new Map([[1, 41]]));
    const twice = mergeSprints(once.values, readSprints(file), new Map([[1, 41]]));
    expect(twice.added).toBe(0);
    expect(twice.values).toEqual(once.values);
  });

  it('error case: keeps the organisation\'s values when its own stored text is broken JSON', () => {
    const r = mergeSprints({ ...empty, lira_sprint_meta: '{broken' }, readSprints({ lira_planned_sprints: ['2027-01'] }), new Map());
    expect(r.values.lira_sprint_meta).toBe('{}');
    expect(r.added).toBe(1);
  });
});
