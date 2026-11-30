import { Search, Ticket, CalendarClock } from 'lucide-react';
import type { Space } from '../../types/space';
import { STATUS_META } from '../../utils/status';
import type { TicketFilters } from '../../utils/sprintTicketList';
import { SprintSelect } from './sprintParts';
import { FilterMultiSelect } from '../common/FilterMultiSelect';
import type { AssigneeOption } from '../../utils/assigneeFilter';

export function AllTicketsHeader({ total, spaceCount, carried, onOpenSprints }: { total: number; spaceCount: number; carried: number; onOpenSprints?: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-lira-text flex items-center gap-2">
          <Ticket className="w-5 h-5 text-lira-blue" /> All tickets
        </h1>
        <p className="text-xs text-lira-muted mt-0.5">
          {total} tickets across {spaceCount} spaces and every sprint · {carried} carried over
        </p>
      </div>
      {onOpenSprints && (
        <button type="button" onClick={onOpenSprints} className="flex items-center gap-1.5 text-sm px-3 py-1.5 border border-lira-border rounded-md bg-white text-lira-text hover:bg-gray-50 cursor-pointer">
          <CalendarClock className="w-4 h-4" /> Sprint planning
        </button>
      )}
    </div>
  );
}

const SELECT_CLASS = 'text-sm border border-lira-border rounded-md px-2.5 py-1.5 bg-white text-lira-text cursor-pointer';

interface FiltersProps {
  spaces: Space[]; assignees: AssigneeOption[]; sprintKeys: string[]; filters: TicketFilters; onFilter: (patch: Partial<TicketFilters>) => void;
  groupBySprint: boolean; onGroupBySprint: (on: boolean) => void;
}

export function AllTicketsFilters({ spaces, assignees, sprintKeys, filters, onFilter, groupBySprint, onGroupBySprint }: FiltersProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-lira-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input
          value={filters.query}
          onChange={e => { onFilter({ query: e.target.value }); }}
          placeholder="Search key, title or label"
          className="text-sm border border-lira-border rounded-md pl-8 pr-3 py-1.5 w-64 bg-white text-lira-text focus:outline-none focus:ring-1 focus:ring-lira-blue"
        />
      </div>
      <select className={SELECT_CLASS} value={filters.spaceId} onChange={e => onFilter({ spaceId: e.target.value === 'all' ? 'all' : Number(e.target.value) })} aria-label="Space">
        <option value="all">All spaces</option>
        {spaces.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <SprintSelect value={filters.sprint} options={sprintKeys} onChange={v => onFilter({ sprint: v })} allLabel="All sprints" className="!text-sm !px-2.5 !py-1.5 !rounded-md" />
      <select className={SELECT_CLASS} value={filters.status} onChange={e => onFilter({ status: e.target.value })} aria-label="Status">
        <option value="all">All statuses</option>
        {Object.entries(STATUS_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
      </select>
      <select className={SELECT_CLASS} value={filters.type} onChange={e => onFilter({ type: e.target.value })} aria-label="Type">
        <option value="all">All types</option>
        <option value="task">Task</option>
        <option value="bug">Bug</option>
        <option value="subtask">Subtask</option>
        <option value="epic">Epic</option>
      </select>
      <FilterMultiSelect
        label="Assignee"
        options={assignees}
        selected={filters.assignees}
        onToggle={v => onFilter({ assignees: filters.assignees.includes(v) ? filters.assignees.filter(x => x !== v) : [...filters.assignees, v] })}
        onClear={() => onFilter({ assignees: [] })}
        searchable
        searchPlaceholder="Search or type a person"
        emptyText="No people"
      />
      <label className="flex items-center gap-1.5 text-xs text-lira-muted cursor-pointer ml-auto">
        <input type="checkbox" checked={groupBySprint} onChange={e => onGroupBySprint(e.target.checked)} /> Group by sprint
      </label>
    </div>
  );
}
