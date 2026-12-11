import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CallScope } from '../../utils/callScopes';
import type { PersonChanges, StandupEntry } from '../../services/standupsApi';
import { statusLabel } from '../../utils/status';
import { currentTimeMs } from '../../utils/clock';
import { activeOrg } from '../../utils/hostedOrg';
import { addDays, dayLabel, dayOf, isEditableDay, notWrittenYet, othersByName, weekdayLabel } from '../../utils/standupEntries';
import { Skeleton } from '../common/Skeleton';
import { placeholderKeys } from '../../utils/listKeys';
import { useMyRole } from '../standup/useCallAccess';
import { StandupEntryForm } from './StandupEntryForm';
import { useStandupEntries, type ChangesLoad } from './useStandupEntries';

interface Props {
  scope: CallScope;
  /** The people who could write a note, when the caller may list them (Owner and Admin); without it there is no "Not written yet" line. */
  expected?: readonly { id: string; name: string }[];
}

const ROWS = placeholderKeys(3, 'entry');
const SMALL_BUTTON = 'rounded px-2 py-1 text-ui border border-lira-border text-lira-text disabled:opacity-50';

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

const PARTS = [['done', 'Done'], ['doing', 'Doing'], ['blockers', 'Blockers']] as const;

function ChangedSince({ changes, person }: { changes: ChangesLoad; person: PersonChanges | undefined }) {
  if (changes.state === 'loading') return <Skeleton className="h-10" />;
  if (changes.state === 'error') return <p className="text-ui text-lira-muted">Changes could not be loaded.</p>;
  return (
    <>
      <h4 className="text-3xs font-bold uppercase tracking-wider text-lira-muted">Changed since {weekdayLabel(changes.data.since)} (as recorded on the tickets)</h4>
      {person && person.changes.length > 0 ? (
        <ul className="space-y-0.5">
          {person.changes.map(c => <li key={`${c.key}-${c.at}`} className="text-ui text-lira-text"><span className="font-mono text-lira-muted">{c.key}</span> {c.title}: {statusLabel(c.from)} to {statusLabel(c.to)}</li>)}
        </ul>
      ) : <p className="text-ui text-lira-muted">No status changes</p>}
    </>
  );
}

function EntryCard({ entry, changes, person }: { entry: StandupEntry; changes: ChangesLoad; person: PersonChanges | undefined }) {
  return (
    <li className="border border-lira-border rounded-lg p-3 grid gap-3 md:grid-cols-2">
      <div className="space-y-1">
        <h3 className="text-sm font-bold text-lira-text">{entry.name}</h3>
        <dl className="space-y-1">
          {PARTS.filter(([id]) => entry[id]).map(([id, label]) => (
            <div key={id}>
              <dt className="inline text-ui font-bold text-lira-text">{label}: </dt>
              <dd className="inline text-ui text-lira-text whitespace-pre-wrap break-words">{entry[id]}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="space-y-1"><ChangedSince changes={changes} person={person} /></div>
    </li>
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

  const canWrite = role !== 'guest' && !n.readOnly && isEditableDay(day, today);
  const entries = n.load.state === 'ready' ? n.load.entries : [];
  const mine = entries.find(e => e.mine);
  const shown = canWrite ? othersByName(entries) : [...entries].sort((a, b) => a.name.localeCompare(b.name));
  const changed = n.changes.state === 'ready' ? n.changes.data.people : [];
  const missing = expected && n.load.state === 'ready' ? notWrittenYet(expected, entries) : [];

  return (
    <section aria-label="Stand-up notes" className="space-y-3">
      <header className="flex flex-wrap items-center gap-3">
        <h2 className="flex-1 min-w-48 text-sm font-bold text-lira-text">Stand-up notes: {scope.name}</h2>
        <DaySwitcher day={day} today={today} onChange={setDay} />
      </header>

      {!canWrite && <p className="text-ui text-lira-muted">{role === 'guest' || n.readOnly ? 'You can read these notes but not write them.' : 'Notes can be changed until the end of the next day.'}</p>}
      {canWrite && <StandupEntryForm mine={mine} resetKey={`${scope.type}|${scope.id}|${day}|${mine?.version ?? 0}`} ready={n.load.state === 'ready'} save={n.save} onSave={d => { void n.submit(d, mine); }} onDelete={() => { if (mine) void n.remove(mine); }} onLoadNewer={n.loadNewer} />}

      {n.load.state === 'loading' && <div role="status" aria-label="Loading stand-up notes" className="space-y-2">{ROWS.map(k => <Skeleton key={k} className="h-20" />)}</div>}
      {n.load.state === 'error' && <p role="alert" className="text-ui text-red-600">{n.load.message} <button type="button" onClick={n.retry} className="underline">Retry</button></p>}
      {n.load.state === 'ready' && entries.length === 0 && <p className="text-ui text-lira-muted">No notes for this day yet.</p>}
      {shown.length > 0 && <ul className="space-y-2">{shown.map(e => <EntryCard key={e.id} entry={e} changes={n.changes} person={changed.find(p => p.userId === e.userId)} />)}</ul>}
      {missing.length > 0 && <p className="text-ui text-lira-muted">Not written yet: {missing.join(', ')}</p>}
    </section>
  );
}
