import { Users } from 'lucide-react';
import { ProgressRing } from '../../common/ProgressRing';
import type { CapacityState } from './useCapacityState';

/** Headline numbers. */
export function CapacityBanner(s: CapacityState) {
  const { space, groupBy, teamTotal, teamDone, teamInProgress, teamPoints } = s;
  const percentDone = teamTotal > 0 ? Math.round((teamDone / teamTotal) * 100) : 0;
  return (
    <>
      {/* ── Top Analytical Banner ── */}
      <div className="bg-white border border-lira-border rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-lira-blue-light text-lira-blue flex items-center justify-center border border-lira-border flex-shrink-0">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-lira-text leading-tight">
                Team Capacity &amp; Workload Allocation
              </h1>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-lira-blue-light text-lira-blue font-bold border border-lira-border">
                Group: {groupBy === 'priority' ? 'Priority' : groupBy === 'epic' ? 'Epic' : groupBy === 'status' ? 'Status' : 'Assignee'}
              </span>
            </div>
            <p className="text-xs text-lira-muted mt-1">
              Bandwidth allocation, sprint delivery distribution, and capacity planning for{' '}
              <strong className="text-lira-text font-semibold">{space?.name || 'Workspace'}</strong>
            </p>
          </div>
        </div>

        {/* Global Metrics Bar */}
        <div className="flex items-center gap-4 bg-gray-50/80 px-4 py-2.5 rounded-xl border border-lira-border flex-shrink-0">
          <div className="text-right">
            <div className="text-3xs font-bold uppercase text-lira-muted tracking-wider">
              Sprint Story Points
            </div>
            <div className="text-xl font-extrabold text-lira-text">
              {teamPoints} pts <span className="text-xs font-normal text-lira-muted">({teamTotal} items)</span>
            </div>
          </div>

          <div className="h-8 w-px bg-lira-border" />

          <div className="text-right">
            <div className="text-3xs font-bold uppercase text-lira-muted tracking-wider">
              Sprint Progress
            </div>
            <div className="text-sm font-semibold text-lira-text mt-0.5">{teamDone} of {teamTotal} done</div>
            <div className="text-2xs text-lira-muted">{teamInProgress} in progress</div>
          </div>

          <ProgressRing percent={percentDone} label={`${percentDone}% done`} discClass="bg-lira-blue-light" trackClass="stroke-lira-border" arcClass="stroke-lira-blue" />
        </div>
      </div>
    </>
  );
}
