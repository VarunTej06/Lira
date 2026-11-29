import type React from 'react';
import { GripHorizontal } from 'lucide-react';
import { PALETTE } from '../../theme/palette';
import { parseDay, xOf, type buildHeader, type buildPlannerRows, type computeRange, type Roadmap } from '../../utils/roadmapUtils';

type Header = ReturnType<typeof buildHeader>;
type Rows = ReturnType<typeof buildPlannerRows>['rows'];
type Range = ReturnType<typeof computeRange>;

interface PlannerGridProps { header: Header; rows: Rows; milestones: Roadmap['milestones']; range: Range; ppd: number; todayX: number }

/** Behind the bars: period gridlines, the lane, epic and ticket row bands, the today line and a guide line per milestone. */
export const PlannerGrid: React.FC<PlannerGridProps> = ({ header, rows, milestones, range, ppd, todayX }) => (
  <>
    {header.bottom.map(c => <div key={c.x} className="absolute top-0 bottom-0 border-r border-lira-border/40" style={{ left: c.x + c.width - 1 }} />)}
    {rows.map(r => (
      <div
        key={`bg-${r.kind}-${r.kind === 'lane' ? r.lane : r.kind === 'epic' ? r.item.id : r.issue.id}`}
        className={`absolute left-0 right-0 border-b ${r.kind === 'lane' ? 'bg-lira-bg/70 border-lira-border/70' : r.kind === 'epic' ? 'border-lira-border/50' : 'border-lira-border/30 bg-lira-bg/20'}`}
        style={{ top: r.y, height: r.h }}
      />
    ))}
    <div className="absolute top-0 bottom-0 w-px bg-red-500/80 z-10" style={{ left: todayX }} />
    {milestones.map(m => (
      <div key={m.id} className={`absolute top-0 bottom-0 border-l border-dashed ${m.kind === 'release' ? 'border-emerald-400/40' : 'border-lira-border'}`} style={{ left: xOf(range, parseDay(m.date), ppd) + ppd / 2 }} title={m.title} />
    ))}
  </>
);

export const PlannerHint: React.FC<{ ticketCount: number; unscheduled: number }> = ({ ticketCount, unscheduled }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-lira-muted">
    <span className="flex items-center gap-1.5"><GripHorizontal className="w-3.5 h-3.5" /> Drag an epic bar or a ticket chip to another day or month. Edges of a bar change its length.</span>
    <span>{ticketCount} tickets shown{unscheduled > 0 ? ` · ${unscheduled} without a due date (dashed, at the start of their sprint month)` : ''}</span>
  </div>
);

/** The date the dragged bar or chip would land on, following the pointer. */
export const DragTip: React.FC<{ text: string; x: number; y: number }> = ({ text, x, y }) => (
  <div className="fixed z-[100] pointer-events-none px-2 py-1 rounded-md bg-lira-text text-lira-bg text-2xs font-semibold" style={{ left: x + 14, top: y + 14, background: PALETTE.textStrong, color: '#fff' }}>
    {text}
  </div>
);
