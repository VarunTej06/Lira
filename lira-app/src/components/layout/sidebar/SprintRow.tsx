import { sprintLink } from '../../../utils/links';
import { confirmDialog } from '../../common/dialogStore';
import { Trash2, CalendarClock } from 'lucide-react';
import { RowMenuButton, ContextItem } from './parts';
import { canDeleteSprint, sprintLabel, sprintName, sprintPhase } from '../../../utils/sprintUtils';
import { reportError } from '../../../utils/reportError';

interface SprintRowProps {
  sprintKey: string;
  counts: { done: number; total: number };
  active: boolean;
  rowMenu: string | null;
  setRowMenu: (key: string | null) => void;
  onSelectSprint?: (key: string) => void;
  onDeleteSprint?: (key: string) => void;
}

/** One sprint in the sidebar: the link, its progress and its "..." menu. */
export function SprintRow({ sprintKey: k, counts: c, active, rowMenu, setRowMenu, onSelectSprint, onDeleteSprint }: SprintRowProps) {
  const phase = sprintPhase(k);
  return (
    <div className="relative group" data-menu-root={`sprint:${k}`}>
      <button
        onClick={() => { setRowMenu(null); onSelectSprint?.(k); }} {...sprintLink(k)}
        title={sprintName(k)}
        data-active={active ? 'true' : undefined}
        className={`w-full flex items-center gap-3 px-3 group-hover:pr-9 min-h-8 py-1.5 rounded-xl text-left text-xs transition-colors duration-100 cursor-pointer ${
          active ? 'text-white font-medium' : 'text-white/70 hover:text-white hover:bg-white/[0.06]'
        }`}
      >
        <span className="w-5 flex justify-center flex-shrink-0">
          <span
            className={`w-2 h-2 rounded-full ${
              phase === 'active' ? 'bg-green-400' : phase === 'upcoming' ? 'bg-sky-400' : 'bg-white/30'
            }`}
          />
        </span>
        <span className="truncate flex-1">{sprintLabel(k)}</span>
        {phase === 'active' && <span className="text-4xs font-bold text-green-300">ACTIVE</span>}
        <span className="text-3xs text-white/60 tabular-nums">{c.done}/{c.total}</span>
      </button>
      <RowMenuButton
        open={rowMenu === `sprint:${k}`}
        onToggle={() => setRowMenu(rowMenu === `sprint:${k}` ? null : `sprint:${k}`)}
        label="Sprint actions"
        menuKey={`sprint:${k}`}
      >
        <ContextItem icon={<CalendarClock className="w-3.5 h-3.5 text-lira-nav-accent" />} label="Open sprint" onClick={() => { setRowMenu(null); onSelectSprint?.(k); }} />
        <div className="border-t border-white/10 my-1" />
        {canDeleteSprint(k) ? (
          <ContextItem
            icon={<Trash2 className="w-3.5 h-3.5" />}
            label="Delete sprint"
            danger
            onClick={() => {
              setRowMenu(null);
              const msg = c.total > 0
                ? `Delete the ${sprintName(k)}?\n\nIts ${c.total} ${c.total === 1 ? 'ticket moves' : 'tickets move'} to the current sprint (${c.done} done). Nothing else is deleted.`
                : `Delete the ${sprintName(k)}? It has no tickets.`;
              void confirmDialog({ title: 'Delete sprint', message: msg, confirmLabel: 'Delete sprint', tone: 'danger' }).then(ok => { if (ok) onDeleteSprint?.(k); }).catch(reportError('confirm the sprint delete'));
            }}
          />
        ) : (
          <div className="px-3 py-2 text-2xs text-white/60 leading-snug max-w-[200px]">The current and next sprints always exist, so they cannot be deleted.</div>
        )}
      </RowMenuButton>
    </div>
  );
}
