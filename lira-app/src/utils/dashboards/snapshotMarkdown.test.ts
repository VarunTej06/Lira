import { describe, expect, it } from 'vitest';
import { makeIssue, makeSpace } from '../../test/factories';
import { CATALOG } from './catalog';
import type { DataCtx } from './metrics';
import { snapshotMarkdown } from './snapshot';
import { buildDashboard } from './store';
import { DEFAULT_FILTERS, type DashboardFilters } from './types';

const NOW = new Date(2026, 10, 9, 12, 0, 0);
const day = (n: number) => new Date(2026, 10, 9 + n, 12, 0, 0);
const space = makeSpace({ id: 1, name: 'Lira', key: 'LIRA' });
const ctx = (issues: ReturnType<typeof makeIssue>[]): DataCtx => ({ issues, spaces: [space], projects: [], roadmaps: [], now: NOW, me: ['vy'] });
const everything = (filters: DashboardFilters = DEFAULT_FILTERS) => buildDashboard({ name: 'All', scenario: 'custom', filters, entryIds: CATALOG.map(c => c.id) });

describe('the written snapshot of a dashboard', () => {
  const epic = makeIssue({ id: 100, type: 'epic', title: 'Big epic', status: 'inprogress', sprint: '2026-11' });
  const issues = [
    epic,
    makeIssue({ id: 1, epicId: 100, status: 'inprogress', assignee: 'Ann', storyPoints: 5, dueDate: day(-2), sprint: '2026-11', updatedAt: day(-6) }),
    makeIssue({ id: 2, epicId: 100, status: 'todo', blocked: true, blockedByIds: [1], assignee: 'Bob', dueDate: day(2), sprint: '2026-11' }),
    makeIssue({ id: 3, status: 'done', resolvedAt: day(-1), assignee: 'Ann', storyPoints: 3, sprint: '2026-11', labels: ['ui'] }),
    makeIssue({ id: 4, status: 'backlog', type: 'bug', priority: 'high', sprint: '2026-11' }),
  ];

  it('writes every kind of widget, with the title and its numbers', () => {
    const md = snapshotMarkdown(everything(), ctx(issues));
    expect(md).toMatch(/^# All\n/);
    expect(md).toContain('Scope: all spaces');
    for (const entry of CATALOG) expect(md, entry.id).toContain(`### ${entry.title}`);
    expect(md).toContain('- Ann');
    expect(md).toContain('| Week ending | Created | Finished | Open |');
    expect(md).toContain('| Person | Open | Points | In progress | Blocked | Overdue |');
    expect(md).toContain('TST-');
    expect(md).not.toMatch(/\n{3,}/);
  });

  it('writes a plain line for each widget that has nothing to show', () => {
    const md = snapshotMarkdown(everything(), ctx([]));
    expect(md).toContain('_Nothing to show._');
    expect(md).toContain('_Nothing here._');
    expect(md).toContain('_Nothing is blocked._');
    expect(md).toContain('_Nothing due in the next 14 days._');
  });

  it('says what the filters narrowed the numbers down to', () => {
    const md = snapshotMarkdown(everything({
      spaceIds: [1, 99], sprint: 'current', range: '30d', assignee: 'me', priorities: ['high'], labels: ['ui'], types: ['bug'],
    }), ctx(issues));
    expect(md).toContain('spaces: Lira, 99');
    expect(md).toContain('current sprint');
    expect(md).toContain('finished work from the last 30 days');
    expect(md).toContain('assigned to me');
    expect(md).toContain('types: bug');
    expect(md).toContain('priority: high');
    expect(md).toContain('labels: ui');
  });

  it('names a chosen sprint and person, or unassigned work', () => {
    expect(snapshotMarkdown(everything({ ...DEFAULT_FILTERS, sprint: '2026-10', assignee: 'Ann' }), ctx(issues))).toContain('sprint 2026-10');
    expect(snapshotMarkdown(everything({ ...DEFAULT_FILTERS, sprint: '2026-10', assignee: 'Ann' }), ctx(issues))).toContain('assigned to Ann');
    expect(snapshotMarkdown(everything({ ...DEFAULT_FILTERS, assignee: 'unassigned' }), ctx(issues))).toContain('unassigned');
  });

  it('marks goals that are met as ok and those that are broken as an alert', () => {
    const d = everything();
    d.goals = [{ id: 'g1', metric: 'blocked', op: 'above', value: 0 }, { id: 'g2', metric: 'overdue', op: 'above', value: 99 }];
    const md = snapshotMarkdown(d, ctx(issues));
    expect(md).toContain('## Alerts');
    expect(md).toMatch(/- ALERT: /);
    expect(md).toMatch(/- ok: /);
  });
});
