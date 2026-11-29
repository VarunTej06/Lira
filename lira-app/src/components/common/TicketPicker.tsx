import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Search } from 'lucide-react';
import type { Issue, IssueType } from '../../types/issue';
import { PickerFooter, PickerHeader, PickerRow } from './TicketPickerParts';
import { AnimatePresence, motion, dialogBackdrop, dialogPanel } from './motionPresets';
import { useResetWhen } from '../../hooks/useResetWhen';
import { must } from '../../utils/must';
import { filterCandidates } from '../../utils/commonTicketFilter';
import { useFocusOnMount } from '../../hooks/useFocusOnMount';

export interface PickedTicket { issue: Issue; relation?: string }

export interface TicketPickerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  hint: string;
  /** The round icon beside the title. */
  icon: React.ReactNode;
  tone?: 'default' | 'danger';
  /** The tickets that may be chosen. The caller decides which; the picker searches, filters by type and sorts them. */
  candidates: Issue[];
  /** Tickets of this space are listed first. */
  homeSpaceId?: number;
  /** Show the All / Epics / Tasks / Bugs / Subtasks filter (leave out when every candidate has the same type). */
  typeFilter?: boolean;
  /** When given, each chosen ticket gets a dropdown to say how it relates; the first is chosen to begin with. */
  relations?: readonly { value: string; label: string }[];
  /** When given, a box above the list creates a new ticket from a name instead of choosing one. */
  create?: { label: string; placeholder: string; onCreate: (name: string) => void };
  confirmLabel: string;
  emptyText: string;
  /** Prefix of the test ids: `<testId>-picker`, `<testId>-<KEY>`, `<testId>-confirm`. */
  testId: string;
  onPick: (picked: PickedTicket[]) => void;
}

const TYPES: { id: IssueType | 'all'; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'epic', label: 'Epics' }, { id: 'task', label: 'Tasks' }, { id: 'bug', label: 'Bugs' }, { id: 'subtask', label: 'Subtasks' },
];
const TONE = {
  default: { icon: 'bg-lira-blue-light text-lira-blue', confirm: 'bg-lira-blue hover:bg-lira-blue-hover text-lira-on-blue' },
  danger: { icon: 'bg-red-100 text-red-600', confirm: 'bg-red-600 hover:bg-red-700 text-white' },
};
const INPUT = 'w-full text-sm border border-lira-border rounded-lg py-2 focus:outline-none focus:border-lira-blue focus:ring-1 focus:ring-lira-blue bg-white text-lira-text';

/** The box that makes a new ticket from a name. Enter creates it. */
function CreateRow({ create }: { create: NonNullable<TicketPickerProps['create']> }) {
  const [name, setName] = useState('');
  const submit = () => { if (name.trim()) { create.onCreate(name.trim()); setName(''); } };
  return (
    <div className="flex items-center gap-2">
      <input
        value={name} onChange={e => setName(e.target.value)} placeholder={create.placeholder} aria-label={create.label}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }}
        className={`${INPUT} px-3`}
      />
      <button type="button" onClick={submit} disabled={!name.trim()} data-testid="picker-create"
        className="flex items-center gap-1 px-3 py-2 text-sm font-semibold rounded-lg border border-lira-blue text-lira-blue hover:bg-lira-blue-light disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap">
        <Plus className="w-3.5 h-3.5" /> {create.label}
      </button>
    </div>
  );
}

/** A dialog to choose one or several tickets: search, filter by type, tick. Used for blockers, links and child tickets. */
export const TicketPicker: React.FC<TicketPickerProps> = (p) => {
  const focusRef = useFocusOnMount<HTMLInputElement>(!p.create);
  const { open, onClose, candidates, homeSpaceId, relations, testId } = p;
  const [query, setQuery] = useState('');
  const [type, setType] = useState<IssueType | 'all'>('all');
  const [chosen, setChosen] = useState<Record<number, string>>({}); // ticket id -> relation ('' when there are no relations)
  const tone = TONE[p.tone ?? 'default'];

  useResetWhen([open], () => { if (open) { setQuery(''); setType('all'); setChosen({}); } });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', onKey, true); // before the ticket underneath sees Escape
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  const shown = useMemo(() => filterCandidates(candidates, query, type, homeSpaceId), [candidates, homeSpaceId, query, type]);

  const toggle = (id: number) => setChosen(c => {
    if (id in c) { const { [id]: _gone, ...rest } = c; return rest; }
    return { ...c, [id]: relations?.[0].value ?? '' };
  });
  const picked = Object.keys(chosen).map(Number).map(id => candidates.find(i => i.id === id)).filter((i): i is Issue => !!i);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div key={`${testId}-picker`} {...dialogBackdrop} className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-black/60"
          onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
          <motion.div {...dialogPanel} role="dialog" aria-modal="true" aria-label={p.title} data-testid={`${testId}-picker`}
            className="bg-white rounded-xl border border-lira-border w-full max-w-lg overflow-hidden flex flex-col max-h-[85vh]">
            <PickerHeader title={p.title} hint={p.hint} icon={p.icon} iconClass={tone.icon} onClose={onClose} />

            <div className="px-5 pt-4 space-y-3">
              {p.create && <CreateRow create={p.create} />}
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-lira-muted" />
                <input ref={focusRef} value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by key or title" aria-label="Search tickets" className={`${INPUT} pl-9 pr-3`} />
              </div>
              {p.typeFilter && (
                <fieldset className="flex flex-wrap gap-1.5" aria-label="Ticket type">
                  {TYPES.map(t => (
                    <button key={t.id} type="button" aria-pressed={type === t.id} onClick={() => setType(t.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-full border cursor-pointer transition-colors ${type === t.id ? 'bg-lira-blue text-lira-on-blue border-lira-blue' : 'border-lira-border text-lira-muted hover:bg-gray-50'}`}>
                      {t.label}
                    </button>
                  ))}
                </fieldset>
              )}
            </div>

            <ul className="flex-1 min-h-[160px] overflow-y-auto px-3 py-3" aria-label="Tickets">
              {shown.length === 0 && <li className="text-sm text-lira-muted text-center py-8">{p.emptyText}</li>}
              {shown.map(i => (
                <PickerRow
                  key={i.id} issue={i} on={must(i.id) in chosen} testId={testId} relation={chosen[must(i.id)]} relations={relations}
                  onToggle={() => toggle(must(i.id))} onRelationChange={value => setChosen(c => ({ ...c, [must(i.id)]: value }))}
                />
              ))}
            </ul>

            <PickerFooter
              picked={picked} confirmLabel={p.confirmLabel} confirmClass={tone.confirm} testId={testId} onClose={onClose}
              onConfirm={() => p.onPick(picked.map(issue => ({ issue, relation: chosen[must(issue.id)] || undefined })))}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
