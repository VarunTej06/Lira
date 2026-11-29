import { Search } from 'lucide-react';
import { SprintSelect } from '../../sprints/sprintParts';
import type { DetailCtx } from './detailContext';
import { TicketRow, TicketsEmptyRow, TicketSubTabs } from './TicketsTabParts';

export function TicketsTab(ctx: DetailCtx) {
  const { onIssueClick, ticketSubTab, setTicketSubTab, ticketSearch, setTicketSearch, ticketSprint, setTicketSprint, sprintKeys, ticketCounts, ticketsToDisplay } = ctx;
  return (
    <div className="flex-1 flex flex-col overflow-hidden min-h-0 bg-white">
      {/* Sub-tabs & Search Toolbar */}
      <div className="px-6 py-3 border-b border-lira-border bg-gray-50/50 flex flex-wrap items-center justify-between gap-3 flex-shrink-0">
        <TicketSubTabs ticketSubTab={ticketSubTab} setTicketSubTab={setTicketSubTab} ticketCounts={ticketCounts} />

        <SprintSelect value={ticketSprint} options={sprintKeys} onChange={setTicketSprint} allLabel="All sprints" title="Filter by sprint" className="!py-1.5 !rounded-lg" />

        {/* Search Within Tickets */}
        <div className="relative max-w-xs w-full">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={ticketSearch}
            onChange={e => setTicketSearch(e.target.value)}
            placeholder="Filter tickets..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-lira-border rounded-lg focus:outline-none focus:border-lira-blue"
          />
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-gray-100 sticky top-0 z-10 border-b border-gray-300">
            <tr>
              <th className="py-2.5 px-3 font-semibold text-gray-700 w-12 text-center">Type</th>
              <th className="py-2.5 px-3 font-semibold text-gray-700 w-28">Key</th>
              <th className="py-2.5 px-3 font-semibold text-gray-700 min-w-[220px]">Title</th>
              <th className="py-2.5 px-3 font-semibold text-gray-700 w-24">Sprint</th>
              <th className="py-2.5 px-3 font-semibold text-gray-700 w-28">Status</th>
              <th className="py-2.5 px-3 font-semibold text-gray-700 w-28">Priority</th>
              <th className="py-2.5 px-3 font-semibold text-gray-700 w-36">Assignee</th>
              <th className="py-2.5 px-3 font-semibold text-gray-700 w-32">Updated Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {ticketsToDisplay.length === 0
              ? <TicketsEmptyRow searching={Boolean(ticketSearch)} />
              : ticketsToDisplay.map(issue => <TicketRow key={issue.id || issue.key} issue={issue} onIssueClick={onIssueClick} />)}
          </tbody>
        </table>
      </div>
    </div>
  );
}
