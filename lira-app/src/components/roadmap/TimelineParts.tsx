import type React from 'react';
import { ChevronDown, Flag, Diamond } from 'lucide-react';
import type { Issue } from '../../types/issue';
import {
  STATUS_META, daysBetween, fmtShort, laneColor, parseDay, resolveItem, xOf,
  type buildHeader, type computeRange, type layoutRows, type Roadmap, type RoadmapItem,
} from '../../utils/roadmapUtils';
import type { Arrow } from '../../utils/roadmapArrows';
import { PALETTE } from '../../theme/palette';
import type { Drag } from './useBarDrag';

// The pieces drawn inside the timeline: the milestone row, the label column, the grid, the dependency arrows and the bars.

export const LABEL_W = 270;
export const MILESTONE_TIER_H = 20;
const BAR_H = 26;

type Rows = ReturnType<typeof layoutRows>['rows'];
type Range = ReturnType<typeof computeRange>;
type Header = ReturnType<typeof buildHeader>;
type PlacedMilestone = Roadmap['milestones'][number] & { x: number; tier: number };

interface MilestoneRowProps { milestones: PlacedMilestone[]; height: number; width: number; onOpen: (id: string) => void }

export const MilestoneRow: React.FC<MilestoneRowProps> = ({ milestones, height, width, onOpen }) => (
  <div className="flex" style={{ height }}>
    <div className="sticky left-0 z-20 bg-lira-surface border-b border-r border-lira-border flex items-center gap-2 px-4 text-xs font-semibold text-lira-text" style={{ width: LABEL_W }}>
      <Flag className="w-3.5 h-3.5 text-lira-blue" /> Milestones &amp; releases
    </div>
    <div className="relative border-b border-lira-border" style={{ width }}>
      {milestones.map(m => (
        <button type="button" key={m.id} onClick={() => onOpen(m.id)} className="absolute -translate-x-[6px] flex flex-col items-start cursor-pointer hover:opacity-80 transition-opacity" style={{ left: m.x, top: 4 + m.tier * MILESTONE_TIER_H }} title={`${m.title} · ${fmtShort(m.date)}`}>
          <div className="flex items-center gap-1 whitespace-nowrap text-3xs font-medium text-lira-text">
            {m.kind === 'release'
              ? <Flag className="w-3 h-3 text-emerald-500 fill-emerald-500/30" />
              : <Diamond className="w-3 h-3 text-lira-blue fill-lira-blue/40" />}
            <span>{m.title}</span>
            <span className="text-lira-muted">{fmtShort(m.date)}</span>
          </div>
        </button>
      ))}
    </div>
  </div>
);

interface LabelColumnProps {
  rows: Rows;
  roadmap: Roadmap;
  issues: Issue[];
  today: Date;
  collapsedLanes: string[];
  onToggleLane: (lane: string) => void;
  onOpenItem: (id: string) => void;
}

/** The sticky left column: a button per lane (folds it) and per item (opens it). */
export const LabelColumn: React.FC<LabelColumnProps> = ({ rows, roadmap, issues, today, collapsedLanes, onToggleLane, onOpenItem }) => (
  <div className="sticky left-0 z-20 bg-lira-surface border-r border-lira-border" style={{ width: LABEL_W }}>
    {rows.map(r => r.kind === 'lane' ? (
      <button type="button"
        key={`l-${r.lane}`}
        onClick={() => onToggleLane(r.lane)}
        className="w-full flex items-center gap-2 px-3 text-left bg-lira-bg/70 border-b border-lira-border/70 cursor-pointer hover:bg-lira-bg"
        style={{ height: r.h }}
      >
        <ChevronDown className={`w-3.5 h-3.5 text-lira-muted transition-transform ${collapsedLanes.includes(r.lane) ? '-rotate-90' : ''}`} />
        <span className="w-2.5 h-2.5 rounded-sm" style={{ background: laneColor(roadmap, r.lane) }} />
        <span className="text-xs font-semibold text-lira-text truncate">{r.lane}</span>
        <span className="ml-auto text-3xs text-lira-muted bg-lira-surface border border-lira-border rounded-full px-1.5">{r.count}</span>
      </button>
    ) : (
      <button type="button"
        key={r.item.id}
        onClick={() => onOpenItem(r.item.id)}
        className="w-full flex items-center gap-2 pl-8 pr-3 text-left border-b border-lira-border/50 cursor-pointer hover:bg-lira-bg/60"
        style={{ height: r.h }}
        title={r.item.title}
      >
        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: STATUS_META[resolveItem(r.item, issues, today).status].color }} />
        <span className="text-xs text-lira-text truncate">{r.item.title}</span>
        {r.item.owner && <span className="ml-auto text-4xs font-bold text-white bg-lira-blue/80 rounded-full w-5 h-5 flex items-center justify-center flex-shrink-0">{r.item.owner.slice(0, 2).toUpperCase()}</span>}
      </button>
    ))}
  </div>
);

interface GridProps { header: Header; rows: Rows; items: RoadmapItem[]; roadmap: Roadmap; range: Range; ppd: number }

/** Period gridlines and the lane and item row bands, with a thin bar per lane showing its first start to last end. */
export const TimelineGrid: React.FC<GridProps> = ({ header, rows, items, roadmap, range, ppd }) => (
  <>
    {/* period gridlines */}
    {header.bottom.map(c => <div key={c.x} className="absolute top-0 bottom-0 border-r border-lira-border/40" style={{ left: c.x + c.width - 1 }} />)}
    {/* weekend / lane bands */}
    {rows.map(r => r.kind === 'lane' ? (
      <div key={`b-${r.lane}`} className="absolute left-0 right-0 bg-lira-bg/70 border-b border-lira-border/70" style={{ top: r.y, height: r.h }}>
        {(() => {
          const inLane = items.filter(i => i.lane === r.lane);
          if (!inLane.length) return null;
          const s = inLane.map(i => i.start).sort()[0];
          const e = inLane.map(i => i.end).sort().slice(-1)[0];
          return <div className="absolute top-[13px] h-2 rounded-full opacity-35" style={{ left: xOf(range, parseDay(s), ppd), width: (daysBetween(parseDay(s), parseDay(e)) + 1) * ppd, background: laneColor(roadmap, r.lane) }} />;
        })()}
      </div>
    ) : (
      <div key={`r-${r.item.id}`} className="absolute left-0 right-0 border-b border-lira-border/40" style={{ top: r.y, height: r.h }} />
    ))}
  </>
);

export const ArrowLayer: React.FC<{ arrows: Arrow[]; width: number; height: number }> = ({ arrows, width, height }) => (
  <svg className="absolute inset-0 pointer-events-none z-10" width={width} height={height} aria-hidden="true">
    <defs>
      <marker id="arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#8590A2" /></marker>
      <marker id="arr-bad" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill={PALETTE.criticalDeep} /></marker>
    </defs>
    {arrows.map(a => (
      <path key={a.id} d={a.d} fill="none" stroke={a.conflict ? PALETTE.criticalDeep : '#8590A2'} strokeWidth={1.4} strokeDasharray={a.conflict ? '4 3' : undefined} markerEnd={`url(#${a.conflict ? 'arr-bad' : 'arr'})`} />
    ))}
  </svg>
);

interface BarProps {
  item: RoadmapItem;
  y: number;
  rowHeight: number;
  issues: Issue[];
  today: Date;
  range: Range;
  ppd: number;
  drag: Drag | null;
  onStartDrag: (e: React.PointerEvent, id: string, mode: Drag['mode']) => void;
}

/** One draggable bar: the body moves the item, the two edges resize it. */
export const TimelineBar: React.FC<BarProps> = ({ item: it, y, rowHeight, issues, today, range, ppd, drag, onStartDrag }) => {
  const { progress, status } = resolveItem(it, issues, today);
  const color = STATUS_META[status].color;
  const left = xOf(range, parseDay(it.start), ppd);
  const w = Math.max(ppd, (daysBetween(parseDay(it.start), parseDay(it.end)) + 1) * ppd);
  const dragging = drag?.id === it.id && drag.moved;
  return (
    <div
      className={`absolute group rounded-md select-none ${dragging ? 'z-20 ring-2 ring-white/60' : 'z-[15]'}`}
      style={{ left, width: w, top: y + (rowHeight - BAR_H) / 2, height: BAR_H, background: `${color}33`, border: `1px solid ${color}`, cursor: dragging ? 'grabbing' : 'grab' }}
      onPointerDown={e => onStartDrag(e, it.id, 'move')}
      title={`${it.title}\n${fmtShort(it.start)} → ${fmtShort(it.end)} · ${progress}%`}
    >
      <div className="absolute inset-y-0 left-0" style={{ width: `${progress}%`, background: color, opacity: 0.6, borderRadius: progress >= 100 ? 5 : '5px 0 0 5px' }} />
      <div className="relative h-full flex items-center px-2 text-2xs font-medium whitespace-nowrap overflow-hidden text-lira-text">
        <span className="truncate">{w > 90 ? it.title : ''}</span>
        {w > 150 && <span className="ml-auto pl-2 opacity-80">{progress}%</span>}
      </div>
      <div className="absolute inset-y-0 left-0 w-2 cursor-ew-resize opacity-0 group-hover:opacity-100 bg-white/40 rounded-l-md" onPointerDown={e => onStartDrag(e, it.id, 'start')} />
      <div className="absolute inset-y-0 right-0 w-2 cursor-ew-resize opacity-0 group-hover:opacity-100 bg-white/40 rounded-r-md" onPointerDown={e => onStartDrag(e, it.id, 'end')} />
      {w <= 90 && (
        <span className="absolute left-full top-1/2 -translate-y-1/2 ml-2 text-2xs text-lira-text whitespace-nowrap pointer-events-none">{it.title}</span>
      )}
    </div>
  );
};
