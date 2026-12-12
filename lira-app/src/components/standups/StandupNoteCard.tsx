import type { ReactNode } from 'react';
import { ArrowRight, TriangleAlert } from 'lucide-react';
import type { PersonChanges, StandupEntry } from '../../services/standupsApi';
import { initialsOf } from '../../utils/accessRows';
import { readableStatus, weekdayLabel } from '../../utils/standupEntries';
import { Avatar } from '../common/Avatar';
import { StatusBadge } from '../common/Badge';
import { Skeleton } from '../common/Skeleton';
import type { ChangesLoad } from './useStandupEntries';

const PARTS = [['done', 'Done'], ['doing', 'Doing'], ['blockers', 'Blockers']] as const;

/** A line as tall as a real compact note: the circle and two lines of text. */
export function NoteSkeleton() {
  return (
    <div className="border border-lira-border rounded-lg p-3 flex gap-3">
      <Skeleton className="w-8 h-8 rounded-full flex-shrink-0" />
      <div className="flex-1 space-y-2"><Skeleton className="h-3 w-24" /><Skeleton className="h-3 w-3/4" /></div>
    </div>
  );
}

/** What the heading above the list says about the status moves: once for everyone, not on every card. */
export function ChangedSinceNote({ changes }: { changes: ChangesLoad }) {
  if (changes.state === 'loading') return null;
  if (changes.state === 'error') return <p className="text-2xs text-lira-muted">Changes could not be loaded.</p>;
  return <p className="text-2xs text-lira-muted">Changed since {weekdayLabel(changes.data.since)} (as recorded on the tickets)</p>;
}

function Moves({ changes, person }: { changes: ChangesLoad; person: PersonChanges | undefined }) {
  if (changes.state === 'loading') return <Skeleton className="h-10" />;
  if (changes.state === 'error') return null;
  if (!person || person.changes.length === 0) return <p className="text-ui text-lira-muted">No status changes</p>;
  return (
    <ul className="space-y-1.5">
      {person.changes.map(c => (
        <li key={`${c.key}-${c.at}`} className="text-ui text-lira-text space-y-0.5">
          <p className="break-words"><span className="font-mono text-lira-muted">{c.key}</span> {c.title}</p>
          <p className="flex items-center gap-1.5">
            <StatusBadge status={c.from} label={readableStatus(c.from)} />
            <ArrowRight className="w-3 h-3 text-lira-muted" aria-hidden /><span className="sr-only">to</span>
            <StatusBadge status={c.to} label={readableStatus(c.to)} />
          </p>
        </li>
      ))}
    </ul>
  );
}

interface CardProps { entry: StandupEntry; changes: ChangesLoad; person: PersonChanges | undefined; /** Shown under the name: for my own note, its buttons and save state. */ actions?: ReactNode }

/** One person's note: their circle and name, Done, Doing and Blockers on the left, the tickets they moved on the right. */
export function EntryCard({ entry, changes, person, actions }: CardProps) {
  return (
    <li className="border border-lira-border rounded-lg p-3 grid gap-3 md:grid-cols-2">
      <div className="flex gap-3 min-w-0">
        <Avatar initials={initialsOf(entry.name)} size="md" title={entry.name} />
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="flex-1 text-sm font-bold text-lira-text">{entry.mine ? 'You' : entry.name}</h3>
            {actions}
          </div>
          <dl className="space-y-1">
            {PARTS.filter(([id]) => entry[id]).map(([id, label]) => (
              <div key={id}>
                <dt className={`inline text-ui font-bold ${id === 'blockers' ? 'text-amber-700' : 'text-lira-text'}`}>
                  {id === 'blockers' && <TriangleAlert className="inline w-3.5 h-3.5 mr-1 -mt-0.5" aria-hidden />}{label}:{' '}
                </dt>
                <dd className="inline text-ui text-lira-text whitespace-pre-wrap break-words">{entry[id]}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <div><Moves changes={changes} person={person} /></div>
    </li>
  );
}
