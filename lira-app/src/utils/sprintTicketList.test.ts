import { describe, expect, it } from 'vitest';
import { makeIssue } from '../test/factories';
import type { PeopleData } from './peopleStore';
import { NO_TICKET_FILTERS, filterAllTickets, groupBySprintKey } from './sprintTicketList';

const issues = [
  makeIssue({ key: 'A-1', title: 'Login page', spaceId: 1, sprint: '2026-10', status: 'done', type: 'task', labels: ['auth'], createdAt: new Date('2026-10-02') }),
  makeIssue({ key: 'A-2', title: 'Search', spaceId: 2, sprint: '2026-11', status: 'todo', type: 'bug', labels: [], createdAt: new Date('2026-11-02') }),
  makeIssue({ key: 'A-3', title: 'Roadmap', spaceId: 1, sprint: '2026-11', status: 'todo', type: 'epic', labels: [], createdAt: new Date('2026-11-03') }),
  makeIssue({ key: 'A-4', title: 'Export', spaceId: 1, sprint: '2026-11', status: 'inprogress', type: 'task', labels: [], createdAt: new Date('2026-11-04') }),
];
const NOBODY: PeopleData = { directory: {}, teams: [] };
const keys = (list: { key: string }[]) => list.map(i => i.key);

describe('filterAllTickets', () => {
  it('keeps everything with no filters, newest sprint first then newest ticket first', () => {
    expect(keys(filterAllTickets(issues, NO_TICKET_FILTERS, NOBODY))).toEqual(['A-4', 'A-3', 'A-2', 'A-1']);
  });
  it('filters by space, status and type', () => {
    expect(keys(filterAllTickets(issues, { ...NO_TICKET_FILTERS, spaceId: 2 }, NOBODY))).toEqual(['A-2']);
    expect(keys(filterAllTickets(issues, { ...NO_TICKET_FILTERS, status: 'todo' }, NOBODY))).toEqual(['A-3', 'A-2']);
    expect(keys(filterAllTickets(issues, { ...NO_TICKET_FILTERS, type: 'bug' }, NOBODY))).toEqual(['A-2']);
  });
  it('a sprint filter leaves out epics, except for the "epics" choice', () => {
    expect(keys(filterAllTickets(issues, { ...NO_TICKET_FILTERS, sprint: '2026-11' }, NOBODY))).toEqual(['A-4', 'A-2']);
    expect(keys(filterAllTickets(issues, { ...NO_TICKET_FILTERS, sprint: 'epics' }, NOBODY))).toEqual(['A-3']);
  });
  it('searches key, title and labels, ignoring case', () => {
    expect(keys(filterAllTickets(issues, { ...NO_TICKET_FILTERS, query: ' LOGIN ' }, NOBODY))).toEqual(['A-1']);
    expect(keys(filterAllTickets(issues, { ...NO_TICKET_FILTERS, query: 'a-2' }, NOBODY))).toEqual(['A-2']);
    expect(keys(filterAllTickets(issues, { ...NO_TICKET_FILTERS, query: 'AUTH' }, NOBODY))).toEqual(['A-1']);
  });
  it('filters by a chosen person, a team and Unassigned', () => {
    const people: PeopleData = { directory: { a: { key: 'a', name: 'Asha', email: 'a@example.com' } }, teams: [{ id: 't', name: 'Core', memberKeys: ['a'] }] };
    const mixed = [makeIssue({ key: 'B-1', assignee: 'Asha' }), makeIssue({ key: 'B-2', assignee: 'Ben' }), makeIssue({ key: 'B-3' })];
    const by = (assignees: string[]) => keys(filterAllTickets(mixed, { ...NO_TICKET_FILTERS, sprint: 'all', assignees }, people)).sort();
    expect(by(['team:t'])).toEqual(['B-1']);
    expect(by(['person:Ben'])).toEqual(['B-2']);
    expect(by(['none', 'person:Ben'])).toEqual(['B-2', 'B-3']);
  });
  it('edge case: a team that no longer exists shows nothing, and no choice shows everything', () => {
    expect(filterAllTickets(issues, { ...NO_TICKET_FILTERS, assignees: ['team:gone'] }, NOBODY)).toEqual([]);
    expect(filterAllTickets(issues, NO_TICKET_FILTERS, NOBODY)).toHaveLength(4);
  });
  it('does not reorder the list it is given', () => {
    const copy = [...issues];
    filterAllTickets(copy, NO_TICKET_FILTERS, NOBODY);
    expect(keys(copy)).toEqual(['A-1', 'A-2', 'A-3', 'A-4']);
  });
});

describe('groupBySprintKey', () => {
  it('groups by sprint, newest first, with epics last', () => {
    const groups = groupBySprintKey(issues);
    expect(groups.map(([k]) => k)).toEqual(['2026-11', '2026-10', 'epic']);
    expect(keys(groups[0][1])).toEqual(['A-2', 'A-4']);
  });
});
