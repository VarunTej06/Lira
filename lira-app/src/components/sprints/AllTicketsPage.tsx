import type React from 'react';
import { useMemo, useState } from 'react';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import { allSprintKeys, currentSprintKey, sprintLabel } from '../../utils/sprintUtils';
import { NO_TICKET_FILTERS, filterAllTickets, groupBySprintKey, type TicketFilters } from '../../utils/sprintTicketList';
import { TicketRow } from './sprintParts';
import { AllTicketsFilters, AllTicketsHeader } from './AllTicketsParts';
import { must } from '../../utils/must';
import { assigneeOptions } from '../../utils/assigneeFilter';
import { usePeopleAndTeams } from '../../hooks/usePeopleAndTeams';

interface AllTicketsPageProps {
  spaces: Space[];
  issues: Issue[];
  onIssueClick: (issue: Issue) => void;
  onOpenSprints?: () => void;
}

const PAGE_SIZE = 100;

/** Every ticket across every space and every sprint, in one searchable list. */
export const AllTicketsPage: React.FC<AllTicketsPageProps> = ({ spaces, issues, onIssueClick, onOpenSprints }) => {
  const [filters, setFilters] = useState<TicketFilters>(NO_TICKET_FILTERS);
  const [groupBySprint, setGroupBySprint] = useState(true);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const { spaceId, sprint } = filters;

  const spaceById = useMemo(() => new Map(spaces.map(s => [must(s.id), s])), [spaces]);
  const keys = useMemo(() => allSprintKeys(issues), [issues]);
  const people = usePeopleAndTeams();
  const assignees = useMemo(() => assigneeOptions(issues, people), [issues, people]);
  const filtered = useMemo(() => filterAllTickets(issues, filters, people), [issues, filters, people]);
  const visible = filtered.slice(0, limit);
  const groups = useMemo(() => groupBySprintKey(visible), [visible]);
  const carried = filtered.filter(i => (i.sprintHistory || []).length > 0).length;

  const onFilter = (patch: Partial<TicketFilters>) => { setFilters({ ...filters, ...patch }); setLimit(PAGE_SIZE); };

  const renderRow = (i: Issue) => (
    <TicketRow
      key={i.id}
      issue={i}
      space={spaceById.get(i.spaceId)}
      showSpace={spaceId === 'all'}
      showSprint={!groupBySprint && i.type !== 'epic'}
      sprintOptions={keys}
      onClick={onIssueClick}
    />
  );

  return (
    <div className="flex-1 overflow-y-auto bg-lira-bg">
      <div className="max-w-6xl mx-auto p-6 space-y-4">
        <AllTicketsHeader total={issues.length} spaceCount={spaces.length} carried={carried} onOpenSprints={onOpenSprints} />

        <AllTicketsFilters spaces={spaces} assignees={assignees} sprintKeys={keys} filters={filters} onFilter={onFilter} groupBySprint={groupBySprint} onGroupBySprint={setGroupBySprint} />

        <p className="text-xs text-lira-muted">
          Showing {visible.length} of {filtered.length}
          {sprint === currentSprintKey() && ' (current sprint)'}
        </p>

        {filtered.length === 0 ? (
          <div className="bg-white border border-dashed border-lira-border rounded-lg py-12 text-center text-sm text-lira-muted">No tickets match these filters.</div>
        ) : groupBySprint ? (
          groups.map(([k, rows]) => (
            <div key={k} className="bg-white border border-lira-border rounded-lg overflow-hidden">
              <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 border-b border-lira-border">
                <span className="text-xs font-semibold text-lira-text">{k === 'epic' ? 'Epics (outside sprints)' : `${sprintLabel(k)} Sprint`}</span>
                {k === currentSprintKey() && <span className="text-3xs bg-green-100 text-green-700 rounded px-1.5 py-0.5 font-semibold">ACTIVE</span>}
                <span className="text-xs text-lira-muted">{rows.length}</span>
              </div>
              {rows.map(renderRow)}
            </div>
          ))
        ) : (
          <div className="bg-white border border-lira-border rounded-lg overflow-hidden">{visible.map(renderRow)}</div>
        )}

        {filtered.length > visible.length && (
          <button type="button" onClick={() => setLimit(l => l + PAGE_SIZE)} className="w-full text-sm py-2 border border-lira-border rounded-md bg-white hover:bg-gray-50 text-lira-text cursor-pointer">
            Show {Math.min(PAGE_SIZE, filtered.length - visible.length)} more
          </button>
        )}
      </div>
    </div>
  );
};
