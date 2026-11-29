import { EMPTY_SPACE_FILTERS, type SpaceFilters } from '../../utils/spaceFilters';
import { useMemo, useState } from 'react';
import { BoardActionBar } from '../board/BoardActionBar';
import { SpaceTabBody, type GroupBy } from './SpaceTabBody';
import { SprintFilterBar } from '../sprints/sprintParts';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';

interface SpaceViewProps {
  space: Space;
  spaces: Space[];
  tab: string;                                   // Summary | Board | List | Calendar | Sprints | Capacity | ...
  onTabChange: (tab: string) => void;
  /** This space's tickets, narrowed by the sprint filter. */
  issues: Issue[];
  allIssues: Issue[];
  sprintKeys: string[];
  sprintFilter: string;
  onSprintFilterChange: (key: string) => void;
  onIssueClick: (issue: Issue) => void;
  onAddIssue: (status: string, opts?: { sprint?: string; spaceId?: number; chooseSpace?: boolean }) => void;
  onOpenAllTickets: () => void;
  isHidden: boolean;
  isArchived: boolean;
  onToggleHide: () => void;
  onToggleArchive: () => void;
  onEditSpace: () => void;
}

/** One space: the action bar with its tabs, and the view of the chosen tab (board, list, calendar, summary, sprints, capacity). */
export function SpaceView(p: SpaceViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterAssignee, setFilterAssignee] = useState(false);
  const [activeFilters, setActiveFilters] = useState<SpaceFilters>(EMPTY_SPACE_FILTERS);
  const [groupBy, setGroupBy] = useState<GroupBy>('status');
  const { space, tab, issues } = p;

  const availableLabels = useMemo(() => {
    const set = new Set<string>();
    issues.forEach(i => { i.labels?.forEach(l => { set.add(l); }); });
    return Array.from(set);
  }, [issues]);

  return (
    <>
      <BoardActionBar
        space={space}
        issues={issues}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        filterAssignee={filterAssignee}
        onFilterAssigneeToggle={() => setFilterAssignee(f => !f)}
        activeTab={tab}
        onTabChange={p.onTabChange}
        onFilterChange={setActiveFilters}
        onGroupChange={setGroupBy}
        onClearFilters={() => setActiveFilters(EMPTY_SPACE_FILTERS)}
        availableLabels={availableLabels}
        isSpaceHidden={p.isHidden}
        isSpaceArchived={p.isArchived}
        onToggleHideSpace={p.onToggleHide}
        onToggleArchiveSpace={p.onToggleArchive}
        onEditSpace={p.onEditSpace}
      />

      {['Board', 'List', 'Calendar', 'Summary'].includes(tab) && (
        <SprintFilterBar value={p.sprintFilter} options={p.sprintKeys} onChange={p.onSprintFilterChange} onManage={() => p.onTabChange('Sprints')} />
      )}

      <SpaceTabBody
        space={space} spaces={p.spaces} tab={tab} issues={issues} allIssues={p.allIssues} searchQuery={searchQuery}
        filterAssignee={filterAssignee} activeFilters={activeFilters} groupBy={groupBy}
        onIssueClick={p.onIssueClick} onAddIssue={p.onAddIssue} onOpenAllTickets={p.onOpenAllTickets}
      />
    </>
  );
}
