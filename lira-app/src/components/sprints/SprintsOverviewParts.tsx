import { sprintLink } from '../../utils/links';
import { CalendarClock, Plus, Layers, Target, ArrowRight } from 'lucide-react';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import {
  isDone, sprintDays, sprintEnd, sprintKindLabel, sprintLabel, sprintName, sprintStart, type sprintStats, type sprintPhase,
} from '../../utils/sprintUtils';
import { PhaseBadge } from './sprintParts';
import { CountUp, GrowBar, GrowColumn } from '../common/motion';

/** One sprint of the overview: its tickets and the numbers worked out from them. */
export interface SprintRow { key: string; list: Issue[]; stats: ReturnType<typeof sprintStats>; phase: ReturnType<typeof sprintPhase>; goal?: string }

const fmt = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

type OpenSprint = (key: string) => void;

export function RolloverNotice({ toClose, onOpenSprint }: { toClose: SprintRow[]; onOpenSprint: OpenSprint }) {
  return (
    <div className="bg-lira-blue-light border border-lira-border rounded-2xl px-4 py-3 space-y-2" role="status" data-testid="overview-rollover">
      {toClose.map(r => (
        <div key={r.key} className="flex items-center gap-3 text-sm text-lira-text">
          <span className="flex-1">
            {sprintName(r.key)} ended with <strong>{r.stats.open}</strong> unfinished ticket{r.stats.open === 1 ? '' : 's'}. Carry {r.stats.open === 1 ? 'it' : 'them'} over?
          </span>
          <button onClick={() => onOpenSprint(r.key)} {...sprintLink(r.key)} className="text-xs font-medium px-3 py-1.5 rounded-lg bg-lira-blue text-lira-on-blue hover:bg-lira-blue-hover cursor-pointer">Review</button>
        </div>
      ))}
    </div>
  );
}

export function OverviewHeader({ onOpenAllTickets, onCreateSprint }: { onOpenAllTickets: () => void; onCreateSprint: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-lira-text flex items-center gap-2">
          <CalendarClock className="w-5 h-5 text-lira-blue" /> Sprints overview
        </h1>
        <p className="text-xs text-lira-muted mt-0.5">Monthly, weekly, bi-weekly or a set number of days. Pick one to plan it, move tickets, or close it.</p>
      </div>
      <div className="flex items-center gap-2">
        <button type="button" onClick={onOpenAllTickets} className="text-sm px-3 py-1.5 border border-lira-border rounded-xl bg-white text-lira-text hover:bg-gray-50 cursor-pointer">All tickets</button>
        <button type="button" onClick={onCreateSprint} className="flex items-center gap-1 text-sm px-3 py-1.5 rounded-xl bg-lira-blue text-lira-on-blue hover:bg-lira-blue-hover cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> New sprint
        </button>
      </div>
    </div>
  );
}

interface VelocityProps { lastSix: SprintRow[]; maxTotal: number; cur: string; onOpenSprint: OpenSprint }

export function VelocityChart({ lastSix, maxTotal, cur, onOpenSprint }: VelocityProps) {
  return (
    <section className="bg-white border border-lira-border rounded-2xl p-4">
      <div className="flex items-baseline justify-between mb-3">
        <h2 className="text-sm font-semibold text-lira-text">Velocity over the last sprints</h2>
        <div className="flex gap-3 text-3xs text-lira-muted">
          <span><span className="inline-block w-2 h-2 bg-gray-300 mr-1 rounded-sm" />Committed</span>
          <span><span className="inline-block w-2 h-2 bg-green-500 mr-1 rounded-sm" />Done</span>
        </div>
      </div>
      <div className="flex items-end gap-4 h-32">
        {lastSix.map((r, n) => (
          <button key={r.key} onClick={() => onOpenSprint(r.key)} {...sprintLink(r.key)} title={`${sprintName(r.key)}: ${r.stats.done}/${r.stats.total}`}
            className="flex-1 flex flex-col items-center justify-end h-full gap-1 cursor-pointer">
            <div className="w-full flex items-end justify-center gap-1 flex-1">
              <GrowColumn className="w-1/3 bg-gray-300 rounded-t-md" delay={n * 0.08} heightPercent={(r.stats.total / maxTotal) * 100} />
              <GrowColumn className="w-1/3 bg-green-500 rounded-t-md" delay={n * 0.08 + 0.1} heightPercent={(r.stats.done / maxTotal) * 100} />
            </div>
            <span className={`text-3xs ${r.key === cur ? 'font-bold text-lira-blue' : 'text-lira-muted'}`}>{sprintLabel(r.key, true)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function SprintsTable({ rows, onOpenSprint }: { rows: SprintRow[]; onOpenSprint: OpenSprint }) {
  return (
    <section className="bg-white border border-lira-border rounded-2xl overflow-hidden">
      <header className="px-4 py-3 border-b border-lira-border flex items-center justify-between">
        <h2 className="text-sm font-semibold text-lira-text flex items-center gap-2"><Layers className="w-4 h-4 text-lira-muted" /> All sprints</h2>
        <span className="text-xs text-lira-muted">{rows.length} sprints</span>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-gray-50 text-lira-muted">
            <tr>
              {['Sprint', 'Status', 'Dates', 'Tickets', 'To do', 'In progress', 'Blocked', 'Done', 'Progress', 'Points', 'Carried', ''].map(h => (
                <th key={h} className="px-3 py-2.5 font-semibold whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-lira-border">
            {rows.map(r => (
              <tr key={r.key} onClick={() => onOpenSprint(r.key)} {...sprintLink(r.key)} className="hover:bg-gray-50 cursor-pointer transition-colors group">
                <td className="px-3 py-2.5">
                  <div className="font-semibold text-lira-text whitespace-nowrap">{sprintName(r.key)}</div>
                  {r.goal && <div className="text-3xs text-lira-muted truncate max-w-[200px]"><Target className="inline w-3 h-3 mr-1 -mt-0.5" />{r.goal}</div>}
                </td>
                <td className="px-3 py-2.5"><PhaseBadge sprint={r.key} /></td>
                <td className="px-3 py-2.5 text-lira-muted whitespace-nowrap">{fmt(sprintStart(r.key))} – {fmt(sprintEnd(r.key))} <span>({sprintKindLabel(r.key)}, {sprintDays(r.key)}d)</span></td>
                <td className="px-3 py-2.5 font-semibold text-lira-text"><CountUp value={r.stats.total} /></td>
                <td className="px-3 py-2.5 text-lira-muted"><CountUp value={r.stats.todo + r.stats.backlog} /></td>
                <td className="px-3 py-2.5 text-lira-blue"><CountUp value={r.stats.inprogress} /></td>
                <td className="px-3 py-2.5 text-red-600">{r.stats.blocked ? <CountUp value={r.stats.blocked} /> : '0'}</td>
                <td className="px-3 py-2.5 text-emerald-600 font-medium"><CountUp value={r.stats.done} /></td>
                <td className="px-3 py-2.5 w-36">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-gray-100 overflow-hidden"><GrowBar className="h-full bg-green-500" percent={r.stats.percent} /></div>
                    <span className="w-8 text-right text-lira-text"><CountUp value={r.stats.percent} suffix="%" /></span>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-lira-muted whitespace-nowrap"><CountUp value={r.stats.donePoints} />/<CountUp value={r.stats.points} /></td>
                <td className="px-3 py-2.5 text-amber-600">{r.stats.carriedIn ? <CountUp value={r.stats.carriedIn} /> : '0'}</td>
                <td className="px-3 py-2.5 text-lira-blue opacity-0 group-hover:opacity-100 transition-opacity"><ArrowRight className="w-3.5 h-3.5" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

interface MatrixProps { spaces: Space[]; lastSix: SprintRow[]; onOpenSprint: OpenSprint }

export function SpaceMatrix({ spaces, lastSix, onOpenSprint }: MatrixProps) {
  return (
    <section className="bg-white border border-lira-border rounded-2xl overflow-hidden">
      <header className="px-4 py-3 border-b border-lira-border">
        <h2 className="text-sm font-semibold text-lira-text">Done / total by space</h2>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-gray-50 text-lira-muted">
            <tr>
              <th className="px-3 py-2.5 font-semibold">Space</th>
              {lastSix.map(r => (
                <th key={r.key} className="px-3 py-2.5 font-semibold text-center whitespace-nowrap">
                  <button onClick={() => onOpenSprint(r.key)} {...sprintLink(r.key)} className="hover:text-lira-blue cursor-pointer">{sprintLabel(r.key, true)}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-lira-border">
            {spaces.map(s => (
              <tr key={s.id}>
                <td className="px-3 py-2 text-lira-text whitespace-nowrap">{s.name}</td>
                {lastSix.map(r => {
                  const l = r.list.filter(i => i.spaceId === s.id);
                  const d = l.filter(isDone).length;
                  return (
                    <td key={r.key} className="px-3 py-2 text-center">
                      {l.length === 0 ? <span className="text-lira-muted">None</span> : (
                        <span className={d === l.length ? 'text-emerald-600 font-semibold' : 'text-lira-text'}>{d}/{l.length}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
