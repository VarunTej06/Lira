import { stackMilestones } from '../../utils/roadmap/milestoneLabels';
import { useElementWidth } from '../../hooks/useElementWidth';
import type React from 'react';
import { useMemo, useRef, useState } from 'react';
import { useScrollToToday } from './useScrollToToday';
import { currentTime } from '../../utils/clock';
import { TimelineHeader } from './TimelineHeader';
import type { Issue } from '../../types/issue';
import {
  buildHeader, computeRange, dependencyIssues, fitPpd, layoutRows, parseDay, xOf,
  type Roadmap, type RoadmapItem, type Zoom,
} from '../../utils/roadmapUtils';
import { dependencyArrows } from '../../utils/roadmapArrows';
import { ArrowLayer, LABEL_W, LabelColumn, MILESTONE_TIER_H, MilestoneRow, TimelineBar, TimelineGrid } from './TimelineParts';
import { useBarDrag, viewWhileDragging } from './useBarDrag';

const HEADER_H = 52;

interface TimelineViewProps {
  roadmap: Roadmap;
  items: RoadmapItem[];            // already filtered
  issues: Issue[];
  zoom: Zoom;
  showDeps: boolean;
  collapsedLanes: string[];
  onToggleLane: (lane: string) => void;
  onChangeItem: (item: RoadmapItem) => void;
  onOpenItem: (id: string) => void;
  onOpenMilestone: (id: string) => void;
  scrollToTodayKey: number;        // bump to scroll to today
}

/** Gantt-style timeline: swimlanes, draggable / resizable bars, progress, dependencies, milestones and a today line. */
export const TimelineView: React.FC<TimelineViewProps> = ({
  roadmap, items, issues, zoom, showDeps, collapsedLanes, onToggleLane, onChangeItem, onOpenItem, onOpenMilestone, scrollToTodayKey,
}) => {
  const [today] = useState(currentTime);
  const scrollRef = useRef<HTMLDivElement>(null);
  const range = useMemo(() => computeRange(roadmap, today), [roadmap, today]);
  const ppd = fitPpd(zoom, range.days, useElementWidth(scrollRef) - LABEL_W); // the calendar fills the panel
  const header = useMemo(() => buildHeader(range, zoom, ppd), [range, zoom, ppd]);
  const { rows, height, yOf } = useMemo(() => layoutRows(items, roadmap.lanes, collapsedLanes), [items, roadmap.lanes, collapsedLanes]);
  const width = range.days * ppd;
  const { drag, startDrag } = useBarDrag({ ppd, items, onOpenItem, onChangeItem });

  const todayX = xOf(range, today, ppd) + ppd / 2;
  useScrollToToday(scrollRef, todayX, `${scrollToTodayKey}:${zoom}`);

  const problems = useMemo(() => dependencyIssues(roadmap.items), [roadmap.items]);
  const conflictKey = useMemo(() => new Set(problems.filter(p => p.kind === 'conflict').map(p => `${p.from}>${p.to}`)), [problems]);

  // Milestone labels are stacked in as many rows as it takes for none to overlap
  const { milestones, milestoneH } = useMemo(() => {
    const placed = stackMilestones([...roadmap.milestones].sort((a, b) => a.date.localeCompare(b.date)).map(m => ({ ...m, x: xOf(range, parseDay(m.date), ppd) + ppd / 2 })));
    return { milestones: placed.labels, milestoneH: 10 + Math.max(2, placed.tiers) * MILESTONE_TIER_H };
  }, [roadmap.milestones, range, ppd]);

  // Dependency arrows between visible bars
  const arrows = useMemo(
    () => (showDeps ? dependencyArrows(items, i => viewWhileDragging(i, drag), { range, ppd, yOf, conflictKey }) : []),
    [items, drag, showDeps, range, ppd, yOf, conflictKey],
  );

  return (
    <div ref={scrollRef} className="relative overflow-auto rounded-2xl border border-lira-border bg-lira-surface" style={{ maxHeight: 'calc(100vh - 250px)', minHeight: 360 }}>
      <div className="relative" style={{ width: LABEL_W + width, minHeight: HEADER_H + milestoneH + height }}>
        <TimelineHeader header={header} width={width} labelWidth={LABEL_W} height={HEADER_H} todayX={todayX} corner="Work item" />

        <MilestoneRow milestones={milestones} height={milestoneH} width={width} onOpen={onOpenMilestone} />

        {/* ── Body: labels + canvas ── */}
        <div className="flex" style={{ height }}>
          <LabelColumn rows={rows} roadmap={roadmap} issues={issues} today={today} collapsedLanes={collapsedLanes} onToggleLane={onToggleLane} onOpenItem={onOpenItem} />

          <div className="relative" style={{ width, height }}>
            <TimelineGrid header={header} rows={rows} items={items} roadmap={roadmap} range={range} ppd={ppd} />

            {/* milestone guide lines */}
            {milestones.map(m => <div key={`g-${m.id}`} className={`absolute top-0 bottom-0 border-l border-dashed ${m.kind === 'release' ? 'border-emerald-400/50' : 'border-lira-border'}`} style={{ left: m.x }} />)}
            {/* today line */}
            <div className="absolute top-0 bottom-0 w-px bg-red-500/80 z-10" style={{ left: todayX }} />

            {showDeps && <ArrowLayer arrows={arrows} width={width} height={height} />}

            {rows.map(r => r.kind === 'item' && (
              <TimelineBar key={r.item.id} item={viewWhileDragging(r.item, drag)} y={r.y} rowHeight={r.h} issues={issues} today={today} range={range} ppd={ppd} drag={drag} onStartDrag={startDrag} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
