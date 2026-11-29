import { CalendarClock, TrendingUp, AlertTriangle, Target } from 'lucide-react';
import type React from 'react';
import { useMemo } from 'react';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import {
  allSprintKeys, currentSprintKey, daysLeft, getIssueSprint, getSprintMeta, isDone, issuesInSprint,
  sprintPhase, sprintStats,
} from '../../utils/sprintUtils';
import { AnimatedValue } from '../common/motion';
import { OverviewHeader, RolloverNotice, SpaceMatrix, SprintsTable, VelocityChart } from './SprintsOverviewParts';

interface SprintsOverviewProps {
  spaces: Space[];
  issues: Issue[];
  onOpenSprint: (key: string) => void;
  onCreateSprint: () => void;
  onOpenAllTickets: () => void;
}

/** All sprints at a glance: headline metrics, a sortable-by-time table, velocity and a per-space matrix. */
export const SprintsOverview: React.FC<SprintsOverviewProps> = ({ spaces, issues, onOpenSprint, onCreateSprint, onOpenAllTickets }) => {
  const work = useMemo(() => issues.filter(i => i.type !== 'epic'), [issues]);
  const keys = useMemo(() => allSprintKeys(work), [work]);
  const cur = currentSprintKey();

  const rows = [...keys].reverse().map(k => {
    const list = issuesInSprint(work, k);
    return { key: k, list, stats: sprintStats(list), phase: sprintPhase(k), goal: getSprintMeta('all', k).goal };
  });

  const active = rows.find(r => r.key === cur);
  const closed = rows.filter(r => r.phase === 'past' && r.stats.total > 0);
  const avgCompletion = closed.length ? Math.round(closed.reduce((a, r) => a + r.stats.percent, 0) / closed.length) : 0;
  const avgVelocity = closed.length ? Math.round(closed.reduce((a, r) => a + r.stats.done, 0) / closed.length) : 0;
  const stranded = work.filter(i => !isDone(i) && sprintPhase(getIssueSprint(i)) === 'past').length;
  // sprints that ended with unfinished work and were never closed: the month-end "carry them over?" prompt
  const toClose = rows.filter(r => r.phase === 'past' && !getSprintMeta('all', r.key).completedAt && r.stats.open > 0).slice(0, 3);
  const carried = work.filter(i => (i.sprintHistory || []).length > 0).length;

  const lastSix = rows.filter(r => r.phase !== 'upcoming').slice(0, 6).reverse();
  const maxTotal = Math.max(1, ...lastSix.map(r => r.stats.total));

  const tiles = [
    { label: 'Active sprint', value: active ? `${active.stats.percent}%` : 'n/a', sub: active ? `${active.stats.done}/${active.stats.total} done · ${daysLeft(cur)}d left` : 'No tickets', icon: <CalendarClock className="w-4 h-4" />, tone: 'text-teal-600 bg-teal-50' },
    { label: 'Avg completion', value: `${avgCompletion}%`, sub: `over ${closed.length} finished sprints`, icon: <Target className="w-4 h-4" />, tone: 'text-lira-blue bg-lira-blue-light' },
    { label: 'Avg velocity', value: avgVelocity, sub: 'tickets done / sprint', icon: <TrendingUp className="w-4 h-4" />, tone: 'text-emerald-600 bg-emerald-50' },
    { label: 'Carried over', value: carried, sub: `${stranded} stuck in ended sprints`, icon: <AlertTriangle className="w-4 h-4" />, tone: 'text-amber-600 bg-amber-50' },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-lira-bg">
      <div className="max-w-6xl mx-auto p-6 space-y-5">
        {toClose.length > 0 && <RolloverNotice toClose={toClose} onOpenSprint={onOpenSprint} />}

        <OverviewHeader onOpenAllTickets={onOpenAllTickets} onCreateSprint={onCreateSprint} />

        {/* Headline metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {tiles.map(t => (
            <div key={t.label} className="bg-white border border-lira-border rounded-2xl px-4 py-3 flex items-center gap-3">
              <span className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${t.tone}`}>{t.icon}</span>
              <div className="min-w-0">
                <div className="text-2xl font-semibold text-lira-text leading-none"><AnimatedValue value={t.value} /></div>
                <div className="text-2xs text-lira-muted mt-1">{t.label}</div>
                <div className="text-3xs text-lira-muted truncate">{t.sub}</div>
              </div>
            </div>
          ))}
        </div>

        <VelocityChart lastSix={lastSix} maxTotal={maxTotal} cur={cur} onOpenSprint={onOpenSprint} />

        <SprintsTable rows={rows} onOpenSprint={onOpenSprint} />

        <SpaceMatrix spaces={spaces} lastSix={lastSix} onOpenSprint={onOpenSprint} />
      </div>
    </div>
  );
};
