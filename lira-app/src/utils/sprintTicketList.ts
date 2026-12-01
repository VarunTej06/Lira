import type { Issue } from '../types/issue';
import { matchesAssignees } from './assigneeFilter';
import type { PeopleData } from './peopleStore';
import { getIssueSprint } from './sprintUtils';

export interface TicketFilters { query: string; spaceId: 'all' | number; sprint: string; status: string; type: string; assignees: string[] }

export const NO_TICKET_FILTERS: TicketFilters = { query: '', spaceId: 'all', sprint: 'all', status: 'all', type: 'all', assignees: [] };

/** The tickets that pass every filter, newest sprint first and, within a sprint, newest ticket first. Epics belong to no sprint. */
export function filterAllTickets(issues: Issue[], f: TicketFilters, people: PeopleData): Issue[] {
  const q = f.query.trim().toLowerCase();
  return issues
    .filter(i => f.spaceId === 'all' || i.spaceId === f.spaceId)
    .filter(i => f.sprint === 'all' || (i.type !== 'epic' && getIssueSprint(i) === f.sprint) || (f.sprint === 'epics' && i.type === 'epic'))
    .filter(i => f.status === 'all' || i.status?.toLowerCase() === f.status)
    .filter(i => f.type === 'all' || i.type === f.type)
    .filter(i => matchesAssignees(i, f.assignees, people))
    .filter(i => !q || i.key.toLowerCase().includes(q) || i.title.toLowerCase().includes(q) || (i.labels || []).some(l => l.toLowerCase().includes(q)))
    .sort((a, b) => getIssueSprint(b).localeCompare(getIssueSprint(a)) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/** Tickets grouped by sprint key (epics under "epic"), newest sprint first and the epics last. */
export function groupBySprintKey(issues: Issue[]): [string, Issue[]][] {
  const map = new Map<string, Issue[]>();
  issues.forEach(i => {
    const k = i.type === 'epic' ? 'epic' : getIssueSprint(i);
    map.set(k, [...(map.get(k) || []), i]);
  });
  return Array.from(map.entries()).sort(([a], [b]) => (a === 'epic' ? 1 : b === 'epic' ? -1 : b.localeCompare(a)));
}
