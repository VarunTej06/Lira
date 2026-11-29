import type React from 'react';
import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { AlertTriangle, Layers, Map as MapIcon, X } from 'lucide-react';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import { useRoadmaps } from '../../hooks/useRoadmaps';
import { dependencyIssues, summarize, toCsv, type Roadmap, type RoadmapItem } from '../../utils/roadmapUtils';
import { addTicketToEpic, setTicketDate, spaceForRoadmap } from '../../services/roadmapEpics';
import { filterRoadmapItems, type RoadmapFilter } from '../../utils/roadmapFilter';
import { RoadmapSummary } from './RoadmapSummary';
import { RoadmapToolbar, type RoadmapPrefs } from './RoadmapToolbar';
import { RoadmapHeader } from './RoadmapHeader';
import { useEnsureEpics, type Notice } from './useEnsureEpics';
import { TimelineView } from './TimelineView';
import { PlannerView } from './PlannerView';
import { HorizonBoard } from './HorizonBoard';
import { RoadmapTable } from './RoadmapTable';
import { ItemModal, MilestoneModal } from './RoadmapModals';
import { blankItem, blankMilestone } from './blankItems';
import { csvFileName, downloadCsv, loadPrefs, savePrefs, toggledLane, uniqueOwners } from './roadmapDetailRules';
import { openIssueEvent, useRoadmapEditing } from './useRoadmapEditing';
import { currentTime } from '../../utils/clock';

interface Props { roadmapId: string; issues: Issue[]; spaces: Space[]; onBack: () => void }

function NoticeBar({ notice, onDismiss }: { notice: NonNullable<Notice>; onDismiss: () => void }) {
  return (
    <div className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${notice.tone === 'error' ? 'border-red-300/60 bg-red-500/10 text-red-600' : 'border-emerald-300/50 bg-emerald-500/10 text-emerald-600'}`}>
      <Layers className="w-4 h-4 mt-0.5 flex-shrink-0" /><span className="flex-1">{notice.text}</span>
      <button type="button" onClick={onDismiss} className="cursor-pointer" aria-label="Dismiss"><X className="w-3.5 h-3.5" /></button>
    </div>
  );
}

function ConflictBanner({ count }: { count: number }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 text-amber-800 px-3 py-2 text-xs">
      <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
      <span>{count} dependency {count === 1 ? 'problem' : 'problems'}: an epic starts before something it depends on has finished. Shown as red dashed arrows on the timeline.</span>
    </div>
  );
}

function RoadmapGone({ onBack }: { onBack: () => void }) {
  return (
    <div className="flex-1 flex items-center justify-center bg-lira-bg">
      <div className="text-center space-y-3">
        <MapIcon className="w-10 h-10 mx-auto text-lira-muted" />
        <p className="text-lira-muted text-sm">This roadmap no longer exists.</p>
        <button type="button" onClick={onBack} className="px-4 py-2 text-sm font-semibold bg-lira-blue text-lira-on-blue rounded-lg cursor-pointer">Back to roadmaps</button>
      </div>
    </div>
  );
}

interface BodyProps {
  roadmap: Roadmap;
  summary: ReturnType<typeof summarize>;
  conflicts: number;
  issues: Issue[];
  spaces: Space[];
  space: Space | undefined;
  today: Date;
  notice: Notice;
  setNotice: Dispatch<SetStateAction<Notice>>;
  update: (id: string, change: (r: Roadmap) => Roadmap) => void;
  remove: (id: string) => void;
  onBack: () => void;
}

/** A roadmap that exists: its header, summary, toolbar, the chosen view and the item and milestone dialogs. */
function RoadmapBody({ roadmap, summary, conflicts, issues, spaces, space, today, notice, setNotice, update, remove, onBack }: BodyProps) {
  const [prefs, setPrefsState] = useState<RoadmapPrefs>(loadPrefs);
  const setPrefs = (patch: Partial<RoadmapPrefs>) => setPrefsState(p => {
    const next = { ...p, ...patch };
    savePrefs(next);
    return next;
  });
  const [filter, setFilterState] = useState<RoadmapFilter>({ search: '', status: 'all', lane: 'all', owner: 'all', period: 'all' });
  const setFilter = (patch: Partial<RoadmapFilter>) => setFilterState(f => ({ ...f, ...patch }));
  const [todayKey, setTodayKey] = useState(0);
  const items = useMemo(() => filterRoadmapItems(roadmap, issues, today, filter), [roadmap, issues, today, filter]);
  const edit = useRoadmapEditing({ roadmap, issues, space, update, setNotice });
  const { editing, setEditing, editingMs, setEditingMs } = edit;
  const toggleLane = (lane: string) => setPrefs({ collapsed: toggledLane(prefs.collapsed, lane) });

  return (
    <div className="flex-1 overflow-y-auto bg-lira-bg">
      <div className="max-w-[1400px] mx-auto p-6 space-y-5">
        <RoadmapHeader
          roadmap={roadmap} space={space} spaces={spaces} onBack={onBack}
          onChange={patch => update(roadmap.id, patch)}
          onDelete={() => { remove(roadmap.id); onBack(); }}
          onExport={() => downloadCsv(toCsv(roadmap, issues, today), csvFileName(roadmap.name, today))}
          onAddMilestone={() => setEditingMs({ ms: blankMilestone(today), isNew: true })}
          onAddItem={() => setEditing({ item: blankItem(roadmap, today), isNew: true })}
        />
        {notice && <NoticeBar notice={notice} onDismiss={() => setNotice(null)} />}
        <RoadmapSummary summary={summary} conflicts={conflicts} />
        <RoadmapToolbar roadmap={roadmap} owners={uniqueOwners(roadmap.items)} prefs={prefs} setPrefs={setPrefs} filter={filter} setFilter={setFilter} onToday={() => setTodayKey(k => k + 1)} />
        {conflicts > 0 && <ConflictBanner count={conflicts} />}

        <RoadmapView roadmap={roadmap} items={items} issues={issues} prefs={prefs} todayKey={todayKey} toggleLane={toggleLane} edit={edit} />
      </div>

      {editing && <ItemModal roadmap={roadmap} item={editing.item} isNew={editing.isNew} issues={issues} space={space} onSave={edit.saveItem} onDelete={edit.deleteItem} onOpenEpic={edit.openByKey} onClose={() => setEditing(null)} />}
      {editingMs && <MilestoneModal milestone={editingMs.ms} isNew={editingMs.isNew} onSave={edit.saveMs} onDelete={edit.deleteMs} onClose={() => setEditingMs(null)} />}
    </div>
  );
}

interface ViewProps {
  roadmap: Roadmap;
  items: RoadmapItem[];
  issues: Issue[];
  prefs: RoadmapPrefs;
  todayKey: number;
  toggleLane: (lane: string) => void;
  edit: ReturnType<typeof useRoadmapEditing>;
}

/** The view chosen in the toolbar: timeline, planner, Now/Next/Later or table. */
function RoadmapView({ roadmap, items, issues, prefs, todayKey, toggleLane, edit }: ViewProps) {
  const { changeItem, openItem, openMilestone } = edit;
  switch (prefs.view) {
    case 'timeline':
      return (
        <>
          <TimelineView
            roadmap={roadmap} items={items} issues={issues} zoom={prefs.zoom} showDeps={prefs.showDeps} collapsedLanes={prefs.collapsed}
            onToggleLane={toggleLane} onChangeItem={changeItem} onOpenItem={openItem} onOpenMilestone={openMilestone} scrollToTodayKey={todayKey}
          />
          <p className="text-2xs text-lira-muted">Drag a bar to reschedule it, drag its edges to change the length, click it to edit. Dashed lines are milestones (violet) and releases (green). Dates are saved on the epic too.</p>
        </>
      );
    case 'planner':
      return (
        <PlannerView
          roadmap={roadmap} items={items} issues={issues} collapsedLanes={prefs.collapsed} onToggleLane={toggleLane} onChangeItem={changeItem}
          onMoveTicket={(issue, date) => { void setTicketDate(issue, date); }} onOpenItem={openItem} onOpenIssue={openIssueEvent}
          onAddTicket={(epic, title) => { void addTicketToEpic(epic, title); }} scrollToTodayKey={todayKey}
        />
      );
    case 'horizon':
      return <HorizonBoard roadmap={roadmap} items={items} issues={issues} onOpenItem={openItem} />;
    case 'table':
      return <RoadmapTable roadmap={roadmap} items={items} issues={issues} onOpenItem={openItem} />;
    default:
      return null;
  }
}

/** One roadmap: timeline, planner (lane > epic > tickets), Now/Next/Later and table views. */
export const RoadmapDetail: React.FC<Props> = ({ roadmapId, issues, spaces, onBack }) => {
  const { roadmaps, update, remove } = useRoadmaps();
  const roadmap: Roadmap | undefined = roadmaps.find(r => r.id === roadmapId);
  const [notice, setNotice] = useState<Notice>(null);
  const today = useMemo(() => currentTime(), []);
  const space = roadmap ? spaceForRoadmap(roadmap, spaces) : undefined;

  useEnsureEpics(roadmap, spaces, issues, space, update, setNotice);

  const summary = useMemo(() => (roadmap ? summarize(roadmap, issues, today) : undefined), [roadmap, issues, today]);
  const problems = useMemo(() => (roadmap ? dependencyIssues(roadmap.items) : []), [roadmap]);

  if (!roadmap || !summary) return <RoadmapGone onBack={onBack} />;

  const conflicts = problems.filter(p => p.kind !== 'missing').length;
  return <RoadmapBody roadmap={roadmap} summary={summary} conflicts={conflicts} issues={issues} spaces={spaces} space={space} today={today} notice={notice} setNotice={setNotice} update={update} remove={remove} onBack={onBack} />;
};
