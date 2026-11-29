import { Ban } from 'lucide-react';
import type { Issue } from '../../types/issue';
import { PALETTE } from '../../theme/palette';

/** The red "Blocked" tag, naming the first blocking ticket and how many more there are. */
export function BlockedBadge({ blockers }: { blockers: Issue[] }) {
  return (
    <span data-testid="blocked-badge" className="inline-flex items-center gap-1 mb-2 px-1.5 py-0.5 text-3xs font-bold uppercase tracking-wide rounded bg-red-100 text-red-700" title="This ticket is blocked">
      <Ban className="w-3 h-3" /> Blocked{blockers.length ? ` by ${blockers[0].key}${blockers.length > 1 ? ` +${blockers.length - 1}` : ''}` : ''}
    </span>
  );
}

/** Up to three label chips, and how many more there are. */
export function LabelChips({ labels }: { labels: string[] }) {
  return (
    <div className="flex flex-wrap gap-1 mb-2">
      {labels.slice(0, 3).map(label => <span key={label} className="px-1.5 py-0.5 text-3xs font-medium rounded bg-lira-blue-light text-lira-text">{label}</span>)}
      {labels.length > 3 && <span className="px-1.5 py-0.5 text-3xs font-medium rounded bg-gray-100 text-lira-muted">+{labels.length - 3}</span>}
    </div>
  );
}

/** "2/5 tasks", the percentage, and a bar in the card's accent colour. */
export function SubtaskProgress({ subtasks, completed, accentColor }: { subtasks: Issue['subtasks']; completed: number; accentColor: string | undefined }) {
  return (
    <div className="mb-2">
      <div className="flex items-center justify-between text-3xs text-lira-muted mb-0.5">
        <span>{completed}/{subtasks.length} tasks</span>
        <span>{Math.round((completed / subtasks.length) * 100)}%</span>
      </div>
      <div className="h-1 bg-gray-100 rounded-full overflow-hidden">
        <div className="h-full rounded-full transition-all" style={{ width: `${(completed / subtasks.length) * 100}%`, backgroundColor: accentColor ?? PALETTE.brand }} />
      </div>
    </div>
  );
}
