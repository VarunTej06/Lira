import { ArrowRightCircle } from 'lucide-react';
import { useMemo, type Dispatch, type SetStateAction } from 'react';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import { followingSprint, type sprintPhase, type burndown } from '../../utils/sprintUtils';
import type { sprintVelocity } from '../../utils/sprintVelocity';
import { must } from '../../utils/must';
import { SprintSelect } from './sprintParts';
import { RetroCard } from './RetroCard';
import { SprintTicketBox } from './SprintTicketBox';
import { BurndownChart, VelocityChart } from './SprintCharts';
import type { SprintFilterValue } from './sprintFilterDefaults';

/** Shown while tickets are ticked: move them to another sprint, or clear the selection. */
function BulkMoveBar({ count, sprint, keys, onMove, onClear }: { count: number; sprint: string; keys: string[]; onMove: (target: string) => void; onClear: () => void }) {
  return (
    <div className="sticky top-0 z-10 flex items-center gap-3 bg-lira-blue text-lira-on-blue rounded-lg px-4 py-2">
      <span className="text-sm font-medium">{count} selected</span>
      <span className="text-xs opacity-80">Move to</span>
      <SprintSelect value="all" options={keys} onChange={v => v !== 'all' && onMove(v)} allLabel="Choose sprint…" className="text-lira-text" />
      <button type="button" onClick={() => onMove(followingSprint(sprint, keys))} className="flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-white/20 hover:bg-white/30 cursor-pointer">
        <ArrowRightCircle className="w-3.5 h-3.5" /> Next sprint
      </button>
      <button type="button" onClick={onClear} className="ml-auto text-xs underline cursor-pointer">Clear</button>
    </div>
  );
}

/** Buttons that jump to each space that has tickets in the sprint. */
function SpaceShortcuts({ spaces, list, onOpenSpace }: { spaces: Space[]; list: Issue[]; onOpenSpace: (spaceId: number) => void }) {
  return (
    <div className="flex flex-wrap gap-2 text-xs text-lira-muted items-center">
      Jump to a space:
      {spaces.filter(s => list.some(i => i.spaceId === s.id)).map(s => (
        <button type="button" key={s.id} onClick={() => onOpenSpace(must(s.id))} className="px-2 py-1 rounded border border-lira-border bg-white hover:bg-gray-50 text-lira-text cursor-pointer">
          {s.name} ({list.filter(i => i.spaceId === s.id).length})
        </button>
      ))}
    </div>
  );
}

export interface SprintTabProps {
  sprint: string; scope: 'all' | number; keys: string[]; list: Issue[]; phase: ReturnType<typeof sprintPhase>;
  burn: ReturnType<typeof burndown>; velocity: ReturnType<typeof sprintVelocity>;
  spaces: Space[]; filterSpaces: Space[];
  retroVersion: number; onEditRetro: () => void; onRetroChanged: () => void; onPickSprint: (key: string) => void;
  selected: Set<number>; setSelected: Dispatch<SetStateAction<Set<number>>>; selectedIssues: Issue[]; onBulkMove: (target: string) => void;
  filter: SprintFilterValue; onFilterChange: (f: SprintFilterValue) => void;
  collapsed: boolean; onToggleCollapsed: () => void;
  onIssueClick: (issue: Issue) => void; onOpenSpace?: (spaceId: number) => void;
}

/** The "Sprint" view: the retro card, burndown and velocity, the ticket box and the shortcuts to each space. */
export function SprintTab(p: SprintTabProps) {
  const spaceById = useMemo(() => new Map(p.spaces.map(s => [must(s.id), s])), [p.spaces]);
  return (
    <>
      <RetroCard sprint={p.sprint} scope={p.scope} version={p.retroVersion} onEdit={p.onEditRetro} onChanged={p.onRetroChanged} />

      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-white border border-lira-border rounded-lg p-4">
          <h3 className="text-sm font-semibold text-lira-text mb-2">Burndown</h3>
          <BurndownChart key={`${p.sprint}-${p.scope}`} data={p.burn} total={p.list.length} />
        </div>
        {/* keyed by sprint so the bars grow again when you switch sprint */}
        <div className="bg-white border border-lira-border rounded-lg p-4">
          <VelocityChart key={`${p.sprint}-${p.scope}`} velocity={p.velocity} sprint={p.sprint} onPick={p.onPickSprint} />
        </div>
      </div>

      {p.selectedIssues.length > 0 && (
        <BulkMoveBar count={p.selectedIssues.length} sprint={p.sprint} keys={p.keys} onMove={p.onBulkMove} onClear={() => p.setSelected(new Set())} />
      )}

      <SprintTicketBox
        sprint={p.sprint} scope={p.scope} keys={p.keys} list={p.list} phase={p.phase}
        filterSpaces={p.filterSpaces} spaceById={spaceById} filter={p.filter} onFilterChange={p.onFilterChange}
        selected={p.selected} setSelected={p.setSelected} collapsed={p.collapsed} onToggleCollapsed={p.onToggleCollapsed}
        onIssueClick={p.onIssueClick}
      />

      {p.scope === 'all' && p.onOpenSpace && p.list.length > 0 && <SpaceShortcuts spaces={p.spaces} list={p.list} onOpenSpace={p.onOpenSpace} />}
    </>
  );
}
