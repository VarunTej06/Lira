import type React from 'react';
import { useState } from 'react';
import { ArrowRightCircle, AlertTriangle } from 'lucide-react';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import { currentSprintKey, followingSprint, getSprintSpaces, setSprintSpaces, sprintLabel, sprintName } from '../../utils/sprintUtils';
import { SprintTab } from './SprintTab';
import { useSprintData, useSprintMoves, useSprintSelection } from './useSprintData';
import { SprintPlanning } from './SprintPlanning';
import { SprintReports } from './SprintReports';
import { EpicTimeline } from './EpicTimeline';
import { CloseSprintModal } from './CloseSprintModal';
import { SprintSpacesPicker } from './SprintSpacesPicker';
import { SprintPageHeader } from './SprintPageHeader';
import { SprintStrip } from './SprintStrip';
import { SprintSummary } from './SprintSummary';
import { Modal } from '../common/Modal';
import { Toast } from '../common/motion';
import { motion } from '../common/motionPresets';
import { slide } from '../common/motionPresets';
import { useResetWhen } from '../../hooks/useResetWhen';
import { useFlash } from '../../hooks/useFlash';
import { must } from '../../utils/must';

type View = 'sprint' | 'planning' | 'reports' | 'epics';
const VIEWS: { id: View; label: string }[] = [
  { id: 'sprint', label: 'Sprint' },
  { id: 'planning', label: 'Planning' },
  { id: 'reports', label: 'Reports' },
  { id: 'epics', label: 'Epics' },
];

interface SprintsPageProps {
  spaces: Space[];
  issues: Issue[];
  /** When set, the page is locked to one space (used by a space's "Sprints" tab). */
  lockedSpaceId?: number;
  onIssueClick: (issue: Issue) => void;
  onOpenSpace?: (spaceId: number) => void;
  /** Create a ticket in the sprint being viewed; spaceId is set only when the page is scoped to one space. */
  onAddIssue?: (status: string, opts?: { sprint: string; spaceId?: number }) => void;
  onOpenAllTickets?: () => void;
  /** Jump to this sprint (e.g. when picked from the sidebar). */
  focusSprint?: string;
  onCreateSprint?: () => void;
  /** Shows a "← All sprints" link back to the overview. */
  onBack?: () => void;
}

/** This sprint has ended and still has unfinished tickets: offer to carry them over. */
function RolloverPrompt({ sprint, keys, unfinished, onCarryOver }: { sprint: string; keys: string[]; unfinished: Issue[]; onCarryOver: () => void }) {
  return (
    <div className="flex items-center gap-3 bg-lira-blue-light border border-lira-border rounded-lg px-4 py-3" role="status" data-testid="rollover-prompt">
      <ArrowRightCircle className="w-4 h-4 text-lira-blue flex-shrink-0" />
      <p className="text-sm text-lira-text flex-1">
        {sprintName(sprint)} ended with <strong>{unfinished.length}</strong> unfinished ticket{unfinished.length > 1 ? 's' : ''}. Carry {unfinished.length > 1 ? 'them' : 'it'} over to {sprintName(followingSprint(sprint, keys))}?
      </p>
      <button type="button" onClick={onCarryOver} className="text-xs font-medium px-3 py-1.5 rounded bg-lira-blue text-lira-on-blue hover:bg-lira-blue-hover cursor-pointer">Carry over and close</button>
    </div>
  );
}

/** Unfinished tickets are still sitting in sprints that have already ended. */
function StrandedPrompt({ count, onMove }: { count: number; onMove: () => void }) {
  return (
    <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
      <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
      <p className="text-sm text-amber-800 flex-1">
        <strong>{count}</strong> unfinished ticket{count > 1 ? 's are' : ' is'} still sitting in sprints that have already ended.
      </p>
      <button type="button" onClick={onMove} className="text-xs font-medium px-3 py-1.5 rounded bg-amber-600 text-white hover:bg-amber-700 cursor-pointer">
        Move to {sprintLabel(currentSprintKey(), true)}
      </button>
    </div>
  );
}

/** Sprint, Planning, Reports and Epics. */
function ViewTabs({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  return (
  <div className="flex gap-1 border-b border-lira-border" role="tablist" aria-label="Sprint views">
    {VIEWS.map(v => (
      <button type="button"
        key={v.id}
        role="tab"
        aria-selected={view === v.id}
        onClick={() => onChange(v.id)}
        className={`relative px-4 py-2 text-sm font-medium -mb-px border-b-2 border-transparent cursor-pointer transition-colors ${view === v.id ? 'text-lira-blue' : 'text-lira-muted hover:text-lira-text'}`}
      >
        {v.label}
        {view === v.id && <motion.span layoutId="sprint-view-underline" transition={slide} className="absolute left-0 right-0 -bottom-[2px] h-0.5 rounded-full bg-lira-blue" aria-hidden />}
      </button>
    ))}
  </div>
  );
}

/** Choose which spaces can add tickets to the sprint from now on. */
function SprintSpacesModal({ isOpen, sprint, spaces, initial, onClose, onSaved }: { isOpen: boolean; sprint: string; spaces: Space[]; initial: number[]; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState<number[]>([]);
  useResetWhen([isOpen], () => { if (isOpen) setDraft(initial); });
  return (
  <Modal isOpen={isOpen} onClose={onClose} title={`Spaces in ${sprintName(sprint)}`} size="md">
    <div className="p-6 space-y-4">
      <SprintSpacesPicker spaces={spaces} value={draft} onChange={setDraft} />
      <p className="text-2xs text-lira-muted">Tickets already in the sprint stay. This decides which spaces can add tickets from now on.</p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="text-sm px-3 py-1.5 rounded-lg border border-lira-border bg-white cursor-pointer">Cancel</button>
        <button type="button"
          onClick={() => { setSprintSpaces(sprint, draft.length && draft.length < spaces.length ? draft : null); onClose(); onSaved(); }}
          className="text-sm px-3 py-1.5 rounded-lg bg-lira-blue text-lira-on-blue cursor-pointer"
        >
          Save
        </button>
      </div>
    </div>
  </Modal>
  );
}

export const SprintsPage: React.FC<SprintsPageProps> = ({
  spaces, issues, lockedSpaceId, onIssueClick, onOpenSpace, onAddIssue, onOpenAllTickets, focusSprint, onCreateSprint, onBack,
}) => {
  const [scope, setScope] = useState<'all' | number>(lockedSpaceId ?? 'all');
  const [sprint, setSprint] = useState(currentSprintKey());
  const [view, setView] = useState<View>('sprint');
  const [boxCollapsed, setBoxCollapsed] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [retroVersion, setRetroVersion] = useState(0);
  const [spacesOpen, setSpacesOpen] = useState(false);
  const { message: toast, flash } = useFlash();

  useResetWhen([lockedSpaceId], () => { if (lockedSpaceId) setScope(lockedSpaceId); });
  useResetWhen([focusSprint], () => { if (focusSprint) setSprint(focusSprint); });
  const { scoped, keys, list, phase, meta, unfinished, stranded, velocity, burn } = useSprintData(issues, scope, sprint);
  const { selected, setSelected, filter, setFilter, selectedIssues } = useSprintSelection(sprint, scope, list);
  const involved = getSprintSpaces(sprint);
  const involvedSpaces = involved ? spaces.filter(s => involved.includes(must(s.id))) : null;

  const { rescueStranded, bulkMove } = useSprintMoves(stranded, selectedIssues, setSelected, flash);
  const bumpRetro = () => setRetroVersion(v => v + 1);

  return (
    <div className="flex-1 overflow-y-auto bg-lira-bg">
      <div className="max-w-6xl mx-auto p-6 space-y-5">
        <SprintPageHeader
          spaces={spaces} scope={scope} onScopeChange={setScope} lockedSpaceId={lockedSpaceId} sprint={sprint}
          onBack={onBack} onCreateSprint={onCreateSprint} onOpenAllTickets={onOpenAllTickets}
        />

        <SprintStrip sprint={sprint} keys={keys} scoped={scoped} onPick={setSprint} />

        {phase === 'past' && !meta.completedAt && unfinished.length > 0 && (
          <RolloverPrompt sprint={sprint} keys={keys} unfinished={unfinished} onCarryOver={() => setCloseOpen(true)} />
        )}

        {stranded.length > 0 && <StrandedPrompt count={stranded.length} onMove={rescueStranded} />}

        <SprintSummary
          sprint={sprint} scope={scope} keys={keys} list={list}
          involvedNames={involvedSpaces ? involvedSpaces.map(s => s.name) : null} involvedCount={involved?.length}
          onEditSpaces={() => setSpacesOpen(true)}
          onAddIssue={onAddIssue} onComplete={() => setCloseOpen(true)} onGoalSaved={bumpRetro}
        />

        <ViewTabs view={view} onChange={setView} />

        <motion.div key={view} initial={{ opacity: 0, x: 28 }} animate={{ opacity: 1, x: 0 }} transition={slide} className="space-y-5">
          {view === 'planning' && <SprintPlanning issues={issues} spaces={spaces} sprint={sprint} keys={keys} scope={scope} onIssueClick={onIssueClick} flash={flash} />}
          {view === 'reports' && <SprintReports key={`${sprint}-${scope}`} issues={issues} sprint={sprint} scope={scope} onIssueClick={onIssueClick} />}
          {view === 'epics' && <EpicTimeline issues={issues} keys={keys} scope={scope} sprint={sprint} onIssueClick={onIssueClick} onPickSprint={k => { setSprint(k); setView('sprint'); }} />}
          {view === 'sprint' && (
            <SprintTab
              sprint={sprint} scope={scope} keys={keys} list={list} phase={phase} burn={burn} velocity={velocity}
              spaces={spaces} filterSpaces={involvedSpaces ?? spaces}
              retroVersion={retroVersion} onEditRetro={() => setCloseOpen(true)} onRetroChanged={bumpRetro} onPickSprint={setSprint}
              selected={selected} setSelected={setSelected} selectedIssues={selectedIssues} onBulkMove={bulkMove}
              filter={filter} onFilterChange={setFilter} collapsed={boxCollapsed} onToggleCollapsed={() => setBoxCollapsed(c => !c)}
              onIssueClick={onIssueClick} onOpenSpace={onOpenSpace}
            />
          )}
        </motion.div>
      </div>

      <SprintSpacesModal isOpen={spacesOpen} sprint={sprint} spaces={spaces} initial={involved ?? []} onClose={() => setSpacesOpen(false)} onSaved={() => flash('Sprint spaces updated')} />

      <CloseSprintModal
        isOpen={closeOpen} onClose={() => setCloseOpen(false)} sprint={sprint} scope={scope} list={list} keys={keys}
        onSaved={msg => { flash(msg); bumpRetro(); }}
      />

      <Toast message={toast} />
    </div>
  );
};
