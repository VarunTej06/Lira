import { SpaceIcon } from '../common/SpaceIcon';
import { CountUp, GrowBar } from '../common/motion';
import { ProgressRing } from '../common/ProgressRing';
import { issueLink } from '../../utils/links';
import { statusLabel } from '../../utils/status';
import type { summaryStats } from '../../utils/summaryStats';
import { ColorDot } from '../common/Icons';
import type React from 'react';
import {
  CheckCircle2, Clock, AlertTriangle, Layers, Tag,
  ArrowUpRight, BarChart2, Zap, TrendingUp
} from 'lucide-react';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import { pressable } from '../../utils/pressable';

export type SummaryStats = ReturnType<typeof summaryStats>;
type Share = (n: number) => number;

/** One labelled row: a count, its percentage, and a bar that grows to it. */
function BarRow({ label, count, percent, barClass, valueClass, pctClass }: {
  label: React.ReactNode; count: number; percent: number; barClass: string; valueClass: string; pctClass: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs font-medium">
        <span className="text-lira-text">{label}</span>
        <span className={valueClass}><CountUp value={count} /> <span className={pctClass}>(<CountUp value={percent} suffix="%" />)</span></span>
      </div>
      <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden">
        <GrowBar className={`h-full ${barClass} rounded-full`} percent={percent} />
      </div>
    </div>
  );
}

export function SummaryHero({ space, stats }: { space: Space | undefined; stats: SummaryStats }) {
  return (
    <div className="flex items-center justify-between bg-white border border-lira-border rounded-xl p-5">
      <div className="flex items-center gap-4">
        {space && (
          <div
            className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl font-bold bg-lira-blue-light text-lira-blue"
            >
            <SpaceIcon icon={space.icon} className="w-6 h-6" />
          </div>
        )}
        <div>
          <h1 className="text-xl font-bold text-lira-text flex items-center gap-2">
            {space?.name || 'Workspace'}
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-lira-blue-light text-lira-blue font-semibold border border-lira-border">
              Summary & Analytics
            </span>
          </h1>
          <p className="text-xs text-lira-muted mt-0.5">
            Live workspace telemetry, sprint velocity, and delivery metrics for {space?.key}
          </p>
        </div>
      </div>

      {/* Global Progress Dial */}
      <div className="flex items-center gap-4 bg-gray-50 px-4 py-2.5 rounded-lg border border-lira-border">
        <div className="text-right">
          <div className="text-2xs font-semibold uppercase text-lira-muted tracking-wider">Completion Rate</div>
          <div className="text-sm font-semibold text-lira-text mt-0.5">{stats.done} of {stats.total} done</div>
        </div>
        <ProgressRing percent={stats.completionRate} label={`${stats.completionRate}% done`} discClass="bg-emerald-50" trackClass="stroke-emerald-100" arcClass="stroke-emerald-500" />
      </div>
    </div>
  );
}

export function StatCards({ stats, share }: { stats: SummaryStats; share: Share }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {[
        { title: 'Total Issues', icon: <Layers className="w-4 h-4 text-lira-blue" />, valueClass: 'text-lira-text', value: stats.total, note: <>Across all Kanban columns</> },
        { title: 'In Progress', icon: <Clock className="w-4 h-4 text-amber-500" />, valueClass: 'text-amber-600', value: stats.inProgress, note: <><CountUp value={share(stats.inProgress)} suffix="%" /> of active workload</> },
        { title: 'Completed', icon: <CheckCircle2 className="w-4 h-4 text-emerald-500" />, valueClass: 'text-emerald-600', value: stats.done, note: <><CountUp value={stats.completionRate} suffix="%" /> resolved successfully</> },
        { title: 'Overdue Issues', icon: <AlertTriangle className={`w-4 h-4 ${stats.overdue > 0 ? 'text-red-500' : 'text-gray-400'}`} />, valueClass: stats.overdue > 0 ? 'text-red-600' : 'text-gray-600', value: stats.overdue, note: <>Requires immediate attention</> },
      ].map(card => (
        <div key={card.title} className="bg-white p-4 rounded-xl border border-lira-border hover:border-lira-blue transition-all">
          <div className="flex items-center justify-between text-lira-muted mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">{card.title}</span>
            {card.icon}
          </div>
          <div className={`text-2xl font-bold ${card.valueClass}`}><CountUp value={card.value} /></div>
          <div className="text-xs text-lira-muted mt-1">{card.note}</div>
        </div>
      ))}
    </div>
  );
}

export function StatusPanel({ stats, share }: { stats: SummaryStats; share: Share }) {
  return (
    <div className="bg-white p-5 rounded-xl border border-lira-border space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-lira-text flex items-center gap-2">
          <BarChart2 className="w-4 h-4 text-lira-blue" />
          Status Breakdown
        </h2>
        <span className="text-xs text-lira-muted font-medium">{stats.total} total</span>
      </div>

      <div className="space-y-3">
        {[
          { label: 'Backlog', count: stats.backlog, color: 'bg-slate-400', textColor: 'text-slate-600' },
          { label: 'To Do', count: stats.todo, color: 'bg-blue-500', textColor: 'text-blue-600' },
          { label: 'In Progress', count: stats.inProgress, color: 'bg-amber-500', textColor: 'text-amber-600' },
          { label: 'Blocked (flagged)', count: stats.blocked, color: 'bg-red-500', textColor: 'text-red-600' },
          { label: 'Done', count: stats.done, color: 'bg-emerald-500', textColor: 'text-emerald-600' },
        ].map(col => (
          <BarRow key={col.label} label={col.label} count={col.count} percent={share(col.count)} barClass={col.color} valueClass={col.textColor} pctClass="text-lira-muted" />
        ))}
      </div>
    </div>
  );
}

export function PriorityPanel({ stats, share }: { stats: SummaryStats; share: Share }) {
  return (
    <div className="bg-white p-5 rounded-xl border border-lira-border space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-lira-text flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-orange-500" />
          Priority Distribution
        </h2>
        <span className="text-xs text-lira-muted font-medium">Urgency breakdown</span>
      </div>

      <div className="space-y-3">
        {[
          { label: 'Highest', key: 'highest', color: 'bg-red-500', dot: '#EF4444' },
          { label: 'High', key: 'high', color: 'bg-orange-500', dot: '#F97316' },
          { label: 'Medium', key: 'medium', color: 'bg-amber-400', dot: '#FBBF24' },
          { label: 'Low', key: 'low', color: 'bg-emerald-400', dot: '#34D399' },
          { label: 'Lowest', key: 'lowest', color: 'bg-slate-400', dot: '#94A3B8' },
        ].map(p => (
          <BarRow
            key={p.key}
            label={<span className="flex items-center gap-1.5"><ColorDot color={p.dot} /> {p.label}</span>}
            count={stats.priorityCounts[p.key] || 0}
            percent={share(stats.priorityCounts[p.key] || 0)}
            barClass={p.color}
            valueClass="text-lira-muted"
            pctClass="text-gray-400"
          />
        ))}
      </div>
    </div>
  );
}

export function EpicPanel({ stats, onIssueClick }: { stats: SummaryStats; onIssueClick: (issue: Issue) => void }) {
  if (stats.epicProgress.length === 0) return null;
  return (
    <div className="bg-white p-5 rounded-xl border border-lira-border space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-lira-text flex items-center gap-2">
          <Zap className="w-4 h-4 text-lira-blue" />
          Epic & Initiative Milestones
        </h2>
        <span className="text-xs text-lira-muted">{stats.epicProgress.length} active epics</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {stats.epicProgress.map(({ epic, totalChildren, completedChildren, progress }) => (
          <div
            key={epic.id}
            {...pressable(() => onIssueClick(epic))} {...issueLink(epic)}
            className="p-3.5 rounded-lg border border-lira-border hover:border-lira-blue hover:bg-lira-blue-light transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-bold text-lira-blue bg-lira-blue-light px-2 py-0.5 rounded flex items-center gap-1">
                <Zap className="w-3 h-3" /> {epic.key}
              </span>
              <span className="text-xs font-semibold text-lira-muted group-hover:text-lira-blue transition-colors flex items-center gap-0.5">
                <CountUp value={progress} suffix="%" /> <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100" />
              </span>
            </div>
            <div className="text-sm font-semibold text-lira-text truncate mb-2">{epic.title}</div>
            <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden mb-1.5">
              <GrowBar className="h-full bg-lira-blue rounded-full" percent={progress} />
            </div>
            <div className="text-2xs text-lira-muted flex justify-between">
              <span><CountUp value={completedChildren} /> of {totalChildren} work items done</span>
              <span className="capitalize text-gray-500">{epic.status}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HighPriorityPanel({ stats, onIssueClick }: { stats: SummaryStats; onIssueClick: (issue: Issue) => void }) {
  return (
    <div className="bg-white p-5 rounded-xl border border-lira-border space-y-3">
      <h2 className="text-sm font-bold text-lira-text flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-red-500" />
        High Priority & Urgent Issues
      </h2>
      {stats.highPriorityIssues.length === 0 ? (
        <p className="text-xs text-lira-muted py-6 text-center">No open high-priority issues! All clear.</p>
      ) : (
        <div className="space-y-2">
          {stats.highPriorityIssues.map(issue => (
            <div
              key={issue.id}
              {...pressable(() => onIssueClick(issue))} {...issueLink(issue)}
              className="flex items-center justify-between p-2.5 rounded-lg border border-lira-border hover:bg-gray-50 transition-all cursor-pointer group"
            >
              <div className="flex items-center gap-2.5 truncate pr-2">
                <span className="text-xs font-bold text-red-600 bg-red-50 px-1.5 py-0.5 rounded border border-red-200">
                  {issue.key}
                </span>
                <span className="text-xs font-medium text-lira-text truncate group-hover:text-lira-blue">
                  {issue.title}
                </span>
              </div>
              <span className="text-3xs uppercase font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 whitespace-nowrap">
                {statusLabel(issue.status)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function LabelsPanel({ stats }: { stats: SummaryStats }) {
  return (
    <div className="bg-white p-5 rounded-xl border border-lira-border space-y-3">
      <h2 className="text-sm font-bold text-lira-text flex items-center gap-2">
        <Tag className="w-4 h-4 text-lira-blue" />
        Top Labels & Domains
      </h2>
      {stats.topLabels.length === 0 ? (
        <p className="text-xs text-lira-muted py-6 text-center">No labels tagged yet on issues.</p>
      ) : (
        <div className="flex flex-wrap gap-2 pt-1">
          {stats.topLabels.map(([label, count]) => (
            <div
              key={label}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-lira-blue-light text-lira-text border border-lira-border rounded-lg text-xs font-semibold"
            >
              <span>#{label}</span>
              <span className="bg-lira-blue/15 text-lira-text px-1.5 py-0.2 rounded-full text-3xs">
                {count}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

