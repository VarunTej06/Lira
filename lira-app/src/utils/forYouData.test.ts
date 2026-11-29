import { describe, expect, it } from 'vitest';
import { makeIssue } from '../test/factories';
import { dueBuckets, recentlyTouched, sortOpenByUrgency } from './forYouData';

const DAY = 86_400_000;
const NOW = new Date('2026-11-10T09:00:00Z').getTime();
const at = (offset: number) => new Date(NOW + offset).toISOString() as never;

describe('sortOpenByUrgency', () => {
  it('drops done tickets, puts higher priority first, then the sooner due date, tickets with no date last', () => {
    const low = makeIssue({ priority: 'low' });
    const highLate = makeIssue({ priority: 'high', dueDate: at(5 * DAY) });
    const highSoon = makeIssue({ priority: 'high', dueDate: at(DAY) });
    const highNone = makeIssue({ priority: 'high' });
    const done = makeIssue({ priority: 'highest', status: 'done' });
    expect(sortOpenByUrgency([low, highNone, done, highLate, highSoon])).toEqual([highSoon, highLate, highNone, low]);
  });
});

describe('recentlyTouched', () => {
  it('skips epics, sorts newest first and keeps the first six', () => {
    const list = Array.from({ length: 8 }, (_, n) => makeIssue({ updatedAt: at(n * 1000) as never }));
    const epic = makeIssue({ type: 'epic', updatedAt: at(99_000) as never });
    const out = recentlyTouched([epic, ...list]);
    expect(out).toHaveLength(6);
    expect(out[0]).toBe(list[7]);
    expect(out).not.toContain(epic);
  });
});

describe('dueBuckets', () => {
  it('splits late tickets from those due within a week, ignoring undated and far-off ones', () => {
    const late = makeIssue({ dueDate: at(-DAY) });
    const soon = makeIssue({ dueDate: at(7 * DAY) });
    const far = makeIssue({ dueDate: at(8 * DAY) });
    const none = makeIssue();
    expect(dueBuckets([late, soon, far, none], NOW)).toEqual({ overdue: [late], dueSoon: [soon] });
  });
});
