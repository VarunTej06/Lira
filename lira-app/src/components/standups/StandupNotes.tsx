import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CallScope } from '../../utils/callScopes';
import { useResetWhen } from '../../hooks/useResetWhen';
import { currentUser } from '../../utils/currentUser';
import { currentTimeMs } from '../../utils/clock';
import { activeOrg } from '../../utils/hostedOrg';
import { addDays, dayLabel, dayOf, isEditableDay, notWrittenYet, othersByName } from '../../utils/standupEntries';
import { placeholderKeys } from '../../utils/listKeys';
import { useMyRole } from '../standup/useCallAccess';
import { StandupEntryForm } from './StandupEntryForm';
import { MyNoteCard, WritePrompt } from './StandupMyNote';
import { ChangedSinceNote, EntryCard, NoteSkeleton } from './StandupNoteCard';
import { useStandupEntries } from './useStandupEntries';

interface Props {
  scope: CallScope;
  /** The people who could write a note, when the caller may list them (Owner and Admin); without it there is no "Not written yet" line. */
  expected?: readonly { id: string; name: string }[];
}

const ROWS = placeholderKeys(3, 'entry');
const SMALL_BUTTON = 'rounded px-2 py-1 text-ui border border-lira-border bg-lira-surface text-lira-text hover:bg-gray-50 disabled:opacity-60 disabled:hover:bg-lira-surface';

function DaySwitcher({ day, today, onChange }: { day: string; today: string; onChange: (d: string) => void }) {
  return (
    <fieldset aria-label="Day" className="flex items-center gap-2">
      <button type="button" aria-label="Previous day" title="Previous day" onClick={() => onChange(addDays(day, -1))} className={SMALL_BUTTON}><ChevronLeft className="w-4 h-4" aria-hidden /></button>
      <span className="text-ui font-bold text-lira-text min-w-24 text-center">{dayLabel(day)}</span>
      <button type="button" aria-label="Next day" title="Next day" disabled={day >= today} onClick={() => onChange(addDays(day, 1))} className={SMALL_BUTTON}><ChevronRight className="w-4 h-4" aria-hidden /></button>
      <button type="button" disabled={day === today} onClick={() => onChange(today)} className={SMALL_BUTTON}>Today</button>
    </fieldset>
  );
}

/**
 * The written stand-up of one scope for one day (ADR-0013): my own entry to write, everyone else's entries with the tickets that moved,
 * and who has not written yet. Past the edit window, or for a Guest, the entries show without the form.
 */
export function StandupNotes({ scope, expected }: Props) {
  const org = activeOrg();
  const role = useMyRole();
  const [today] = useState(() => dayOf(new Date(currentTimeMs())));
  const [day, setDay] = useState(today);
  const entryScope = { scopeType: scope.type, scopeId: scope.id };
  const n = useStandupEntries(org, entryScope, day);

  const [open, setOpen] = useState(false);
  useResetWhen([scope.type, scope.id, day], () => setOpen(false));
  const [dirty, setDirty] = useState(false);
  const savedAt = n.save.kind === 'saved' ? n.save.at : '';
  useResetWhen([savedAt], () => { if (savedAt) setOpen(false); });

  const canWrite = role !== 'guest' && !n.readOnly && isEditableDay(day, today);
  const ready = n.load.state === 'ready';
  const entries = n.load.state === 'ready' ? n.load.entries : [];
  const mine = entries.find(e => e.mine);
  const others = canWrite ? othersByName(entries) : [...entries].sort((a, b) => a.name.localeCompare(b.name));
  const changed = n.changes.state === 'ready' ? n.changes.data.people : [];
  const personOf = (userId: string) => changed.find(p => p.userId === userId);
  const missing = expected && ready ? notWrittenYet(expected, entries) : [];
  const formKey = `${scope.type}|${scope.id}|${day}|${mine?.version ?? 0}`;
  useResetWhen([formKey], () => setDirty(false));
  const showForm = canWrite && (open || dirty || (!mine && (!ready || entries.length === 0)));
  const showPrompt = canWrite && !showForm && !mine;

  return (
    <section aria-label="Stand-up notes" className="space-y-3">
      <header className="flex flex-wrap items-center gap-3">
        <h2 className="flex-1 min-w-48 text-sm font-bold text-lira-text">Stand-up notes: {scope.name}</h2>
        <DaySwitcher day={day} today={today} onChange={setDay} />
      </header>

      {!canWrite && <p className="text-ui text-lira-muted">{role === 'guest' || n.readOnly ? 'You can read these notes but not write them.' : 'Notes can be changed until the end of the next day.'}</p>}
      {showForm && <StandupEntryForm mine={mine} focusFirst={open} resetKey={formKey} onDirtyChange={setDirty} ready={ready} save={n.save} onSave={d => { void n.submit(d, mine); }} onCancel={open ? () => { setOpen(false); setDirty(false); } : undefined} onLoadNewer={n.loadNewer} />}
      {showPrompt && <WritePrompt name={currentUser().name} day={day} onWrite={() => setOpen(true)} />}

      {n.load.state === 'loading' && <div role="status" aria-label="Loading stand-up notes" className="space-y-2">{ROWS.map(k => <NoteSkeleton key={k} />)}</div>}
      {n.load.state === 'error' && <p role="alert" className="text-ui text-red-600">{n.load.message} <button type="button" onClick={n.retry} className="underline">Retry</button></p>}
      {ready && entries.length === 0 && <p className="text-ui text-lira-muted">No notes for this day yet.</p>}
      {entries.length > 0 && <ChangedSinceNote changes={n.changes} />}
      {(others.length > 0 || (mine && canWrite && !showForm)) && (
        <ul className="space-y-2">
          {mine && canWrite && !showForm && <MyNoteCard mine={mine} changes={n.changes} person={personOf(mine.userId)} save={n.save} onEdit={() => setOpen(true)} onDelete={() => { void n.remove(mine); }} onLoadNewer={n.loadNewer} />}
          {others.map(e => <EntryCard key={e.id} entry={e} changes={n.changes} person={personOf(e.userId)} />)}
        </ul>
      )}
      {missing.length > 0 && <p className="text-ui text-lira-muted">Not written yet: {missing.join(', ')}</p>}
    </section>
  );
}
