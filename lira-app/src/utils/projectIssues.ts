import type { Issue } from '../types/issue';
import type { Project } from '../types/project';
import { getIssueSprint } from './sprintUtils';
import { isMine as assignedToMe } from './currentUser';
import { isHosted } from './edition';
import type { TicketSubTab } from '../components/projects/detail/types';

const OPEN_STATUSES = ['backlog', 'todo', 'inprogress'];
const HIGH_PRIORITIES = ['highest', 'high'];

const isDone = (i: Issue) => i.status.toLowerCase() === 'done';
const isOpen = (i: Issue) => OPEN_STATUSES.includes(i.status.toLowerCase());
const isHigh = (i: Issue) => HIGH_PRIORITIES.includes(i.priority?.toLowerCase());
const isMine = (i: Issue) => {
  if (isHosted()) return assignedToMe(i);
  const a = (i.assignee || '').toLowerCase();
  const init = (i.assigneeInitials || '').toUpperCase();
  return a.includes('varun') || a.includes('tej') || init === 'VY' || a === 'vy';
};

/** Tickets that belong to the project: same space, or a key that starts with the project key. */
export function issuesOfProject(issues: Issue[], project: Pick<Project, 'spaceId' | 'key'>): Issue[] {
  return issues.filter(i => {
    if (project.spaceId && i.spaceId === project.spaceId) return true;
    return Boolean(project.key && i.key.startsWith(`${project.key}-`));
  });
}

export function projectStats(issues: Issue[]) {
  const total = issues.length;
  const count = (status: string) => issues.filter(i => i.status.toLowerCase() === status).length;
  const done = count('done');
  const inProgress = count('inprogress');
  const todo = count('todo');
  const backlog = count('backlog');
  return {
    total, done, inProgress, todo, backlog,
    blocked: issues.filter(i => i.blocked).length,
    open: backlog + todo + inProgress,
    percent: total > 0 ? Math.round((done / total) * 100) : 0,
  };
}

export function projectInitialsOf(name: string, key: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase() || key.slice(0, 2).toUpperCase() || 'PR';
}

/** Unknown or missing priorities count as medium. */
export function priorityCountsOf(issues: Issue[]) {
  const counts = { highest: 0, high: 0, medium: 0, low: 0, lowest: 0 };
  issues.forEach(i => {
    const p = (i.priority || 'medium').toLowerCase() as keyof typeof counts;
    if (counts[p] !== undefined) counts[p]++;
    else counts.medium++;
  });
  return counts;
}

export function recentIssuesOf(issues: Issue[], limit = 5): Issue[] {
  const time = (i: Issue) => new Date(i.updatedAt || i.createdAt).getTime();
  return [...issues].sort((a, b) => time(b) - time(a)).slice(0, limit);
}

export function ticketCountsOf(issues: Issue[]): Record<TicketSubTab, number> {
  return {
    all: issues.length,
    open: issues.filter(isOpen).length,
    completed: issues.filter(isDone).length,
    high_priority: issues.filter(isHigh).length,
    my_tasks: issues.filter(isMine).length,
  };
}

const SUB_TAB_FILTERS: Partial<Record<TicketSubTab, (i: Issue) => boolean>> = {
  open: isOpen,
  completed: isDone,
  high_priority: isHigh,
  my_tasks: isMine,
};

/** The ticket list for a sub-tab, then narrowed by sprint (epics never match a sprint) and a text search on key, title and assignee. */
export function filterTickets(issues: Issue[], subTab: TicketSubTab, sprint: string, search: string): Issue[] {
  const byTab = SUB_TAB_FILTERS[subTab];
  let list = byTab ? issues.filter(byTab) : issues;
  if (sprint !== 'all') list = list.filter(i => i.type !== 'epic' && getIssueSprint(i) === sprint);
  if (search.trim()) {
    const q = search.toLowerCase();
    list = list.filter(i => i.key.toLowerCase().includes(q) || i.title.toLowerCase().includes(q) || Boolean(i.assignee?.toLowerCase().includes(q)));
  }
  return list;
}
