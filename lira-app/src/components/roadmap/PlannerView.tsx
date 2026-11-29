import { useElementWidth } from '../../hooks/useElementWidth';
import type React from 'react';
import { useMemo, useRef, useState } from 'react';
import { useScrollToToday } from './useScrollToToday';
import { currentTime } from '../../utils/clock';
import { TimelineHeader } from './TimelineHeader';
import { PlannerLabels } from './PlannerLabels';
import { EpicBar, TicketBar } from './PlannerBars';
import { dragTip } from './plannerDrag';
import { DragTip, PlannerGrid, PlannerHint } from './PlannerGrid';
import { usePlannerDrag } from './usePlannerDrag';
import type { Issue } from '../../types/issue';
import {
  buildHeader, buildPlannerRows, computeRange, fitPpd,
  ticketDate, xOf,
  type Roadmap, type RoadmapItem,
} from '../../utils/roadmapUtils';

const LABEL_W = 380;
const HEADER_H = 52;

interface PlannerViewProps {
  roadmap: Roadmap;
  items: RoadmapItem[];                 // already filtered
  issues: Issue[];
  collapsedLanes: string[];
  onToggleLane: (lane: string) => void;
  onChangeItem: (item: RoadmapItem) => void;           // an epic was moved or resized
  onMoveTicket: (issue: Issue, date: Date) => void;    // a ticket was dropped on a new date
  onOpenItem: (id: string) => void;
  onOpenIssue: (issue: Issue) => void;
  onAddTicket: (epic: Issue, title: string) => void;
  scrollToTodayKey: number;
}

/** Lane > epic > ticket rows against a calendar. Drag an epic bar or a ticket chip to another day or month to reschedule it. */
export const PlannerView: React.FC<PlannerViewProps> = ({
  roadmap, items, issues, collapsedLanes, onToggleLane, onChangeItem, onMoveTicket, onOpenItem, onOpenIssue, onAddTicket, scrollToTodayKey,
}) => {
  const [today] = useState(currentTime);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [collapsedEpics, setCollapsedEpics] = useState<string[]>([]);
  const [adding, setAdding] = useState<{ id: string; text: string } | null>(null);

  const { rows, height } = useMemo(
    () => buildPlannerRows(items, roadmap.lanes, issues, collapsedLanes, collapsedEpics),
    [items, roadmap.lanes, issues, collapsedLanes, collapsedEpics],
  );

  // The calendar must also cover every ticket that is shown
  const range = useMemo(() => {
    const extra: Date[] = [];
    rows.forEach(r => { if (r.kind === 'ticket') extra.push(ticketDate(r.issue).date); });
    return computeRange(roadmap, today, extra);
  }, [roadmap, rows, today]);
  const ppd = fitPpd('months', range.days, useElementWidth(scrollRef) - LABEL_W); // the calendar fills the panel
  const header = useMemo(() => buildHeader(range, 'months', ppd), [range, ppd]);
  const width = range.days * ppd;
  const todayX = xOf(range, today, ppd) + ppd / 2;
  useScrollToToday(scrollRef, todayX, scrollToTodayKey);

  const { drag, start } = usePlannerDrag({ scrollRef, labelWidth: LABEL_W, items, issues, ppd, onOpenItem, onOpenIssue, onChangeItem, onMoveTicket });

  const tip = dragTip(drag, items, issues);

  const toggleEpic = (id: string) => setCollapsedEpics(c => (c.includes(id) ? c.filter(x => x !== id) : [...c, id]));
  const submitAdd = () => {
    if (!adding) return;
    const row = rows.find(r => r.kind === 'epic' && r.item.id === adding.id);
    if (row && row.kind === 'epic' && row.epic && adding.text.trim()) onAddTicket(row.epic, adding.text.trim());
    setAdding(null);
  };

  const unscheduled = rows.filter(r => r.kind === 'ticket' && !ticketDate(r.issue).scheduled).length;
  const ticketCount = rows.filter(r => r.kind === 'ticket').length;

  return (
    <div className="space-y-2">
      <PlannerHint ticketCount={ticketCount} unscheduled={unscheduled} />

      <div ref={scrollRef} className="relative overflow-auto rounded-2xl border border-lira-border bg-lira-surface" style={{ maxHeight: 'calc(100vh - 280px)', minHeight: 360 }}>
        <div className="relative" style={{ width: LABEL_W + width, minHeight: HEADER_H + height }}>
          <TimelineHeader header={header} width={width} labelWidth={LABEL_W} height={HEADER_H} todayX={todayX} corner="Lane · Epic · Ticket" />

          {/* body */}
          <div className="flex" style={{ height }}>
            <PlannerLabels
              roadmap={roadmap} rows={rows} issues={issues} today={today} width={LABEL_W} collapsedLanes={collapsedLanes}
              adding={adding} setAdding={setAdding} submitAdd={submitAdd} onToggleLane={onToggleLane} toggleEpic={toggleEpic}
              onOpenItem={onOpenItem} onOpenIssue={onOpenIssue}
            />

            {/* canvas */}
            <div className="relative" style={{ width, height }}>
              <PlannerGrid header={header} rows={rows} milestones={roadmap.milestones} range={range} ppd={ppd} todayX={todayX} />

              {rows.map(r => {
                if (r.kind === 'epic') return <EpicBar key={`eb-${r.item.id}`} item={r.item} y={r.y} h={r.h} drag={drag} issues={issues} today={today} range={range} ppd={ppd} onStart={start} />;
                if (r.kind === 'ticket') return <TicketBar key={`tb-${r.issue.id}`} issue={r.issue} y={r.y} h={r.h} drag={drag} range={range} ppd={ppd} onStart={start} />;
                return null;
              })}
            </div>
          </div>
        </div>
      </div>

      {drag?.moved && tip && <DragTip text={tip} x={drag.x} y={drag.y} />}
    </div>
  );
};
