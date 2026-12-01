import { Construction } from 'lucide-react';
import { Link } from 'react-router-dom';
import { KanbanBoard } from '../board/KanbanBoard';
import { SummaryView } from '../board/SummaryView';
import { CapacityView } from '../board/CapacityView';
import { ListView } from '../layout/ListView';
import { CalendarView } from '../layout/CalendarView';
import { SprintsPage } from '../sprints/SprintsPage';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import type { SpaceFilters } from '../../utils/spaceFilters';
import { spacePath } from '../../routes';
import { isHosted } from '../../utils/edition';
import { must } from '../../utils/must';
import { ScopePeoplePanel } from '../people/ScopePeoplePanel';

export type GroupBy = 'status' | 'assignee' | 'priority' | 'epic';

const KNOWN_TABS = ['Board', 'List', 'Calendar', 'Summary', 'Capacity', 'Sprints'];

export interface SpaceTabBodyProps {
  space: Space;
  spaces: Space[];
  tab: string;
  issues: Issue[];
  allIssues: Issue[];
  searchQuery: string;
  filterAssignee: boolean;
  activeFilters: SpaceFilters;
  groupBy: GroupBy;
  onIssueClick: (issue: Issue) => void;
  onAddIssue: (status: string, opts?: { sprint?: string; spaceId?: number; chooseSpace?: boolean }) => void;
  onOpenAllTickets: () => void;
}

/** The view of the chosen tab: board, list, calendar, summary, sprints, capacity, people (local edition), or a "coming soon" note. */
export function SpaceTabBody({ space, spaces, tab, issues, allIssues, searchQuery, filterAssignee, activeFilters, groupBy, onIssueClick, onAddIssue, onOpenAllTickets }: SpaceTabBodyProps) {
  return (
    <>
      {tab === 'Sprints' && (
        <SprintsPage
          key={space.id}
          spaces={spaces}
          issues={allIssues}
          lockedSpaceId={space.id}
          onIssueClick={onIssueClick}
          onAddIssue={onAddIssue}
          onOpenAllTickets={onOpenAllTickets}
        />
      )}

      {tab === 'Board' && (
        <div className="flex-1 overflow-hidden min-h-0 flex flex-col">
          <KanbanBoard
            issues={issues}
            space={space}
            searchQuery={searchQuery}
            filterAssignee={filterAssignee}
            onIssueClick={onIssueClick}
            onAddIssue={onAddIssue}
            activeFilters={activeFilters}
            groupBy={groupBy}
          />
        </div>
      )}

      {tab === 'List' && (
        <div className="flex-1 overflow-hidden min-h-0 flex flex-col">
          <ListView issues={issues} space={space} onSelectIssue={onIssueClick} searchQuery={searchQuery} activeFilters={activeFilters} />
        </div>
      )}

      {tab === 'Calendar' && (
        <div className="flex-1 overflow-hidden min-h-0 flex flex-col">
          <CalendarView issues={issues} space={space} onSelectIssue={onIssueClick} />
        </div>
      )}

      {tab === 'Summary' && <SummaryView issues={issues} space={space} onIssueClick={onIssueClick} />}

      {tab === 'Capacity' && (
        <CapacityView
          issues={issues}
          space={space}
          onIssueClick={onIssueClick}
          searchQuery={searchQuery}
          filterAssignee={filterAssignee}
          activeFilters={activeFilters}
          groupBy={groupBy}
        />
      )}

      {tab === 'People' && !isHosted() && <ScopePeoplePanel owner={`space:${must(space.id)}`} title={`People in ${space.name}`} kind="space" />}

      {!KNOWN_TABS.includes(tab) && !(tab === 'People' && !isHosted()) && (
        <div className="flex-1 flex items-center justify-center bg-lira-bg">
          <div className="text-center space-y-3">
            <Construction className="w-12 h-12 mx-auto text-lira-muted" />
            <p className="text-lira-muted text-sm font-medium">{tab} view coming soon</p>
            <Link to={spacePath(space.key, 'Board')} className="text-lira-blue text-sm hover:underline cursor-pointer">Back to Board</Link>
          </div>
        </div>
      )}
    </>
  );
}
