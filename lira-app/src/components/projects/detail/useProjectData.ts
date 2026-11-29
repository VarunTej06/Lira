import { useMemo, useState } from 'react';
import type { Project } from '../../../types/project';
import type { Issue } from '../../../types/issue';
import { allSprintKeys, getIssueSprint } from '../../../utils/sprintUtils';
import { filterTickets, issuesOfProject, priorityCountsOf, projectInitialsOf, projectStats, recentIssuesOf, ticketCountsOf } from '../../../utils/projectIssues';
import type { TicketSubTab } from './types';

/** The project's tickets and everything derived from them: stats, priorities, recent activity, board and ticket-list filters. */
export function useProjectData(project: Project, issues: Issue[]) {
  const projectIssues = useMemo(() => issuesOfProject(issues, { spaceId: project.spaceId, key: project.key }), [issues, project.spaceId, project.key]);
  const stats = useMemo(() => projectStats(projectIssues), [projectIssues]);
  const projectInitials = useMemo(() => projectInitialsOf(project.name, project.key), [project.name, project.key]);
  const priorityCounts = useMemo(() => priorityCountsOf(projectIssues), [projectIssues]);
  const recentIssues = useMemo(() => recentIssuesOf(projectIssues), [projectIssues]);

  // ── Tab 2: Board Filters ──
  const [boardSearchQuery, setBoardSearchQuery] = useState('');
  const [filterAssignee, setFilterAssignee] = useState(false);
  const [boardPriorityFilter, setBoardPriorityFilter] = useState('');

  const boardActiveFilters = useMemo(() => ({
    priorities: boardPriorityFilter ? [boardPriorityFilter] : [],
    labels: [],
  }), [boardPriorityFilter]);

  // ── Tab 3: Tickets View State ──
  const [ticketSubTab, setTicketSubTab] = useState<TicketSubTab>('all');
  const [ticketSearch, setTicketSearch] = useState('');
  const [ticketSprint, setTicketSprint] = useState('all');
  const [boardSprint, setBoardSprint] = useState('all');
  const boardIssues = useMemo(
    () => boardSprint === 'all' ? projectIssues : projectIssues.filter(i => i.type === 'epic' || getIssueSprint(i) === boardSprint),
    [projectIssues, boardSprint]
  );
  const sprintKeys = useMemo(() => allSprintKeys(projectIssues), [projectIssues]);

  const ticketCounts = useMemo(() => ticketCountsOf(projectIssues), [projectIssues]);
  const ticketsToDisplay = useMemo(
    () => filterTickets(projectIssues, ticketSubTab, ticketSprint, ticketSearch),
    [projectIssues, ticketSubTab, ticketSearch, ticketSprint]
  );

  return {
    projectIssues,
    stats,
    projectInitials,
    priorityCounts,
    recentIssues,
    boardSearchQuery,
    setBoardSearchQuery,
    filterAssignee,
    setFilterAssignee,
    boardPriorityFilter,
    setBoardPriorityFilter,
    boardActiveFilters,
    ticketSubTab,
    setTicketSubTab,
    ticketSearch,
    setTicketSearch,
    ticketSprint,
    setTicketSprint,
    boardSprint,
    setBoardSprint,
    boardIssues,
    sprintKeys,
    ticketCounts,
    ticketsToDisplay,
  };
}

export type ProjectData = ReturnType<typeof useProjectData>;
