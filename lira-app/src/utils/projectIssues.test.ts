import { describe, expect, it } from 'vitest';
import { makeIssue } from '../test/factories';
import { filterTickets, issuesOfProject, priorityCountsOf, projectInitialsOf, projectStats, recentIssuesOf, ticketCountsOf } from './projectIssues';

describe('issuesOfProject', () => {
  const issues = [
    makeIssue({ key: 'AA-1', spaceId: 1 }),
    makeIssue({ key: 'BB-2', spaceId: 2 }),
    makeIssue({ key: 'CC-3', spaceId: 3 }),
  ];
  it('matches by space id', () => expect(issuesOfProject(issues, { spaceId: 2, key: 'ZZ' }).map(i => i.key)).toEqual(['BB-2']));
  it('matches by key prefix', () => expect(issuesOfProject(issues, { spaceId: 0, key: 'CC' }).map(i => i.key)).toEqual(['CC-3']));
  it('does not match a longer key that only starts the same', () => expect(issuesOfProject(issues, { spaceId: 0, key: 'A' })).toEqual([]));
});

describe('projectStats', () => {
  it('counts statuses, blocked, open and the percent done', () => {
    const s = projectStats([
      makeIssue({ status: 'done' }), makeIssue({ status: 'Done' }), makeIssue({ status: 'todo', blocked: true }),
      makeIssue({ status: 'inprogress' }), makeIssue({ status: 'backlog' }),
    ]);
    expect(s).toEqual({ total: 5, done: 2, inProgress: 1, todo: 1, backlog: 1, blocked: 1, open: 3, percent: 40 });
  });
  it('is zero for no tickets', () => expect(projectStats([]).percent).toBe(0));
});

describe('projectInitialsOf', () => {
  it('uses the first letters of two words', () => expect(projectInitialsOf('  web  app ', 'WA')).toBe('WA'));
  it('uses the first two letters of one word', () => expect(projectInitialsOf('lira', 'X')).toBe('LI'));
  it('falls back to the key, then PR', () => {
    expect(projectInitialsOf('', 'kx')).toBe('KX');
    expect(projectInitialsOf('', '')).toBe('PR');
  });
});

describe('priorityCountsOf', () => {
  it('counts known priorities and treats missing or unknown ones as medium', () => {
    const counts = priorityCountsOf([
      makeIssue({ priority: 'high' }), makeIssue({ priority: 'LOW' as never }),
      makeIssue({ priority: 'weird' as never }), makeIssue({ priority: undefined as never }),
    ]);
    expect(counts).toEqual({ highest: 0, high: 1, medium: 2, low: 1, lowest: 0 });
  });
});

describe('recentIssuesOf', () => {
  it('sorts by last update, newest first, and keeps five', () => {
    const issues = Array.from({ length: 7 }, (_, n) => makeIssue({ key: `K-${n}`, createdAt: new Date(`2026-01-0${n + 1}T00:00:00Z`), updatedAt: new Date(`2026-01-0${n + 1}T00:00:00Z`) }));
    expect(recentIssuesOf(issues).map(i => i.key)).toEqual(['K-6', 'K-5', 'K-4', 'K-3', 'K-2']);
  });
  it('does not reorder the list it is given', () => {
    const issues = [makeIssue({ key: 'A', createdAt: new Date('2026-01-01T00:00:00Z'), updatedAt: new Date('2026-01-01T00:00:00Z') }), makeIssue({ key: 'B', createdAt: new Date('2026-02-01T00:00:00Z'), updatedAt: new Date('2026-02-01T00:00:00Z') })];
    recentIssuesOf(issues);
    expect(issues.map(i => i.key)).toEqual(['A', 'B']);
  });
});

describe('ticket sub-tabs', () => {
  const issues = [
    makeIssue({ key: 'P-1', title: 'Login page', status: 'done', priority: 'high', assignee: 'Varun Tej', sprint: '2026-11' }),
    makeIssue({ key: 'P-2', title: 'Search', status: 'todo', priority: 'low', assignee: 'Sam', sprint: '2026-10' }),
    makeIssue({ key: 'P-3', title: 'Roadmap', status: 'inprogress', priority: 'highest', assignee: undefined, type: 'epic', sprint: '2026-11' }),
  ];
  it('counts each sub-tab', () => {
    expect(ticketCountsOf(issues)).toEqual({ all: 3, open: 2, completed: 1, high_priority: 2, my_tasks: 1 });
  });
  it('filters by sub-tab', () => {
    expect(filterTickets(issues, 'open', 'all', '').map(i => i.key)).toEqual(['P-2', 'P-3']);
    expect(filterTickets(issues, 'completed', 'all', '').map(i => i.key)).toEqual(['P-1']);
    expect(filterTickets(issues, 'high_priority', 'all', '').map(i => i.key)).toEqual(['P-1', 'P-3']);
    expect(filterTickets(issues, 'my_tasks', 'all', '').map(i => i.key)).toEqual(['P-1']);
  });
  it('keeps epics out of a sprint filter', () => expect(filterTickets(issues, 'all', '2026-11', '').map(i => i.key)).toEqual(['P-1']));
  it('searches key, title and assignee, ignoring case and blank searches', () => {
    expect(filterTickets(issues, 'all', 'all', 'LOGIN').map(i => i.key)).toEqual(['P-1']);
    expect(filterTickets(issues, 'all', 'all', 'sam').map(i => i.key)).toEqual(['P-2']);
    expect(filterTickets(issues, 'all', 'all', 'p-3').map(i => i.key)).toEqual(['P-3']);
    expect(filterTickets(issues, 'all', 'all', '   ')).toHaveLength(3);
  });
});
