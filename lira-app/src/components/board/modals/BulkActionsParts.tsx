import type { ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import { statusLabel } from '../../../utils/status';
import { must } from '../../../utils/must';
import type { Issue } from '../../../types/issue';

/** The selection count with Select all and Delete, above the rows that apply a change to the selection (the children). */
export function BulkToolbar({ count, total, allSelected, isProcessing, onToggleAll, onDelete, children }: {
  count: number; total: number; allSelected: boolean; isProcessing: boolean; onToggleAll: () => void; onDelete: () => void; children: ReactNode;
}) {
  return (
    <div className="bg-gray-50 border border-lira-border rounded-xl p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-lira-border pb-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-lira-text">Selected: <span className="text-lira-blue">{count}</span> of {total}</span>
              <button type="button" onClick={onToggleAll} className="text-xs text-lira-blue font-semibold hover:underline cursor-pointer ml-2">{allSelected ? 'Deselect all' : 'Select all'}</button>
            </div>
            {count > 0 && (
              <button type="button" onClick={onDelete} disabled={isProcessing} className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors cursor-pointer">
                <Trash2 className="w-3.5 h-3.5" />Delete Selected ({count})
              </button>
            )}
          </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {children}
      </div>
    </div>
  );
}

/** Every ticket of the space with a tick box. */
export function BulkIssueList({ issues, selectedIds, onToggle }: { issues: Issue[]; selectedIds: Set<number>; onToggle: (id: number) => void }) {
  return (
    <div className="max-h-64 overflow-y-auto border border-lira-border rounded-xl divide-y divide-lira-border">
      {issues.map(issue => {
        const checked = selectedIds.has(must(issue.id));
        return (
          <label key={issue.id} className={`p-2.5 flex items-center justify-between text-xs cursor-pointer transition-colors ${checked ? 'bg-lira-blue-light/70' : 'hover:bg-gray-50'}`}>
            <div className="flex items-center gap-3 min-w-0 flex-1 pr-3">
              <input type="checkbox" checked={checked} onChange={() => onToggle(must(issue.id))} className="w-4 h-4 text-lira-blue rounded border-gray-300 pointer-events-none" />
              <span className="font-mono font-bold text-lira-blue flex-shrink-0">{issue.key}</span>
              <span className="truncate text-lira-text font-medium">{issue.title}</span>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <span className="text-3xs uppercase font-semibold px-2 py-0.5 rounded bg-gray-100 text-lira-muted">{statusLabel(issue.status)}</span>
              <span className="text-3xs uppercase font-semibold px-2 py-0.5 rounded bg-gray-100 text-lira-muted">{issue.priority}</span>
            </div>
          </label>
        );
      })}
    </div>
  );
}
