import { issueLink } from '../../../utils/links';
import { Clock, CheckCircle2, AlertCircle } from 'lucide-react';
import type { Issue } from '../../../types/issue';
import type { Space } from '../../../types/space';
import { relativeTime } from './shared';
import { YOUR_WORK_TABS, type YourWorkTab } from '../../../utils/navYourWork';

const statusIcon = (status: string) => {
  if (status === 'done') return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />;
  if (status === 'inprogress') return <Clock className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />;
  return <AlertCircle className="w-3.5 h-3.5 text-lira-nav-accent flex-shrink-0" />;
};

interface YourWorkPanelProps {
  tab: YourWorkTab;
  setTab: (tab: YourWorkTab) => void;
  items: Issue[];
  spaceMap: Record<number, Space>;
  onPick: (issue: Issue) => void;
}

/** The open "Your work" menu: three tabs and the tickets of the chosen one. */
export function YourWorkPanel({ tab, setTab, items, spaceMap, onPick }: YourWorkPanelProps) {
  return (
    <div className="absolute top-full left-0 mt-2 w-80 bg-lira-nav border border-white/10 rounded-2xl z-50 animate-scale-in origin-top-left overflow-hidden transition-all duration-150">
      <div className="flex border-b border-white/10 px-2 pt-2 gap-1 bg-white/5">
        {YOUR_WORK_TABS.map(t => (
          <button type="button"
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-t-lg transition-colors cursor-pointer ${
              tab === t.id
                ? 'bg-lira-nav text-white border-t border-x border-white/10'
                : 'text-white/50 hover:text-white hover:bg-white/5'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="max-h-64 overflow-y-auto py-1">
        {items.length === 0 ? (
          <p className="text-xs text-white/40 text-center py-6">
            {tab === 'starred' ? 'Star work items to see them here.' : 'No items found.'}
          </p>
        ) : (
          items.map(issue => (
            <button
              key={issue.key}
              onClick={() => onPick(issue)} {...issueLink(issue)}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-white/10 transition-all duration-150 text-left cursor-pointer"
            >
              {statusIcon(issue.status)}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span className="text-3xs font-mono text-white/40 flex-shrink-0">{issue.key}</span>
                  <span className="text-xs text-white/80 truncate">{issue.title}</span>
                </div>
                <div className="text-3xs text-white/30">
                  {spaceMap[issue.spaceId]?.name ?? 'Space'} · {relativeTime(issue.updatedAt)}
                </div>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
