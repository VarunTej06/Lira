import { statusLabel } from '../../../utils/status';
import { TypeIcon } from '../../common/Icons';
import { Ticket } from 'lucide-react';
import { Avatar } from '../../common/Avatar';
import { ISSUE_TYPE_CONFIG } from '../../../types/issue';
import type { Issue } from '../../../types/issue';
import { formatRelativeDate, formatAbsoluteDate } from '../../../utils/dateUtils';
import { SprintChip } from '../../sprints/sprintParts';
import { getStatusBadgeClass, getPriorityBadge } from './badges';
import { getIssueSprint } from '../../../utils/sprintUtils';
import type { DetailCtx } from './detailContext';

type SubTab = DetailCtx['ticketSubTab'];

/** Each sub-tab with its label and the badge colour its count wears while the tab is not selected. */
const SUB_TABS: { id: SubTab; label: string; badge: string }[] = [
  { id: 'all', label: 'All', badge: 'bg-gray-100 text-gray-700' },
  { id: 'open', label: 'Open', badge: 'bg-amber-100 text-amber-800' },
  { id: 'completed', label: 'Completed', badge: 'bg-emerald-100 text-emerald-800' },
  { id: 'high_priority', label: 'High Priority', badge: 'bg-red-100 text-red-800' },
  { id: 'my_tasks', label: 'My Tasks', badge: 'bg-lira-blue-light text-lira-blue' },
];

export function TicketSubTabs({ ticketSubTab, setTicketSubTab, ticketCounts }: Pick<DetailCtx, 'ticketSubTab' | 'setTicketSubTab' | 'ticketCounts'>) {
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto">
      {SUB_TABS.map(t => (
        <button type="button"
          key={t.id}
          onClick={() => setTicketSubTab(t.id)}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
            ticketSubTab === t.id
              ? 'bg-lira-blue text-lira-on-blue'
              : 'bg-white border border-lira-border text-lira-muted hover:text-lira-text'
          }`}
        >
          <span>{t.label}</span>
          <span className={`text-2xs px-1.5 py-0.2 rounded-full ${ticketSubTab === t.id ? 'bg-lira-blue text-lira-on-blue' : t.badge}`}>
            {ticketCounts[t.id]}
          </span>
        </button>
      ))}
    </div>
  );
}

export function TicketRow({ issue, onIssueClick }: { issue: Issue; onIssueClick: DetailCtx['onIssueClick'] }) {
  return (
    <tr
      onClick={() => onIssueClick?.(issue)}
      className="hover:bg-lira-blue-light/50 transition-colors cursor-pointer group"
    >
      <td className="py-2.5 px-3 text-center text-sm">
        <span title={ISSUE_TYPE_CONFIG[issue.type]?.label || issue.type}>
          <TypeIcon type={issue.type} className="w-4 h-4" />
        </span>
      </td>

      {/* Key */}
      <td className="py-2.5 px-3 font-mono font-bold text-lira-blue group-hover:underline whitespace-nowrap">
        {issue.key}
      </td>

      {/* Title */}
      <td className="py-2.5 px-3">
        <div className="font-medium text-lira-text group-hover:text-lira-blue transition-colors line-clamp-1">
          {issue.title}
        </div>
      </td>

      <td className="py-2.5 px-3 whitespace-nowrap">
        {issue.type === 'epic'
          ? <span className="text-lira-muted">None</span>
          : <SprintChip sprint={getIssueSprint(issue)} carried={(issue.sprintHistory || []).length > 0} />}
      </td>

      {/* Status Badge */}
      <td className="py-2.5 px-3 whitespace-nowrap">
        <span className={`inline-block px-2 py-0.5 rounded text-2xs font-semibold border capitalize ${getStatusBadgeClass(issue.status)}`}>
          {statusLabel(issue.status)}
        </span>
      </td>

      {/* Priority Dot */}
      <td className="py-2.5 px-3 whitespace-nowrap">
        {getPriorityBadge(issue.priority)}
      </td>

      {/* Assignee Avatar */}
      <td className="py-2.5 px-3 whitespace-nowrap">
        <div className="flex items-center gap-2">
          <Avatar
            initials={issue.assigneeInitials || (issue.assignee ? issue.assignee.slice(0, 2).toUpperCase() : 'UN')}
            size="xs"
          />
          <span className="truncate max-w-[110px] text-lira-text">
            {issue.assignee || 'Unassigned'}
          </span>
        </div>
      </td>

      {/* Updated Date */}
      <td className="py-2.5 px-3 whitespace-nowrap text-lira-muted text-xs">
        {formatRelativeDate(issue.updatedAt || issue.createdAt) || formatAbsoluteDate(issue.updatedAt || issue.createdAt)}
      </td>
    </tr>
  );
}

export function TicketsEmptyRow({ searching }: { searching: boolean }) {
  return (
    <tr>
      <td colSpan={8} className="py-12 text-center text-gray-500">
        <div className="flex flex-col items-center justify-center gap-2">
          <Ticket className="w-8 h-8 text-gray-300" />
          <p className="text-sm font-semibold text-lira-text">No tickets found</p>
          <p className="text-xs text-lira-muted">
            {searching ? 'Try adjusting your search query.' : 'There are no tickets matching the active sub-tab.'}
          </p>
        </div>
      </td>
    </tr>
  );
}
