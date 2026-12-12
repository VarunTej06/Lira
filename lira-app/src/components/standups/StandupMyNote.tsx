import { Pencil, Trash2 } from 'lucide-react';
import type { PersonChanges, StandupEntry } from '../../services/standupsApi';
import { initialsOf } from '../../utils/accessRows';
import { dayLabel } from '../../utils/standupEntries';
import { Avatar } from '../common/Avatar';
import { confirmDialog } from '../common/dialogStore';
import { BUTTON } from '../teams/teamsUi';
import { EntryCard } from './StandupNoteCard';
import { SaveProblems } from './StandupEntryForm';
import { saveStatusText, type ChangesLoad, type SaveState } from './useStandupEntries';

const SMALL = 'inline-flex items-center gap-1 rounded px-2 py-1 text-ui border border-lira-border disabled:opacity-60';

interface MineProps { mine: StandupEntry; changes: ChangesLoad; person: PersonChanges | undefined; save: SaveState; onEdit: () => void; onDelete: () => void; onLoadNewer: () => void }

/** My note as a card like everyone else's, with Edit and Delete (after a question) and, below, how the last save went. */
export function MyNoteCard({ mine, changes, person, save, onEdit, onDelete, onLoadNewer }: MineProps) {
  const saving = save.kind === 'saving';
  const confirmDelete = async () => {
    if (await confirmDialog({ title: 'Delete your note for this day?', message: 'It disappears for everyone who can see these notes.', confirmLabel: 'Delete', tone: 'danger' })) onDelete();
  };
  const actions = (
    <>
      <span role="status" className="text-ui text-lira-muted">{saveStatusText(save)}</span>
      <button type="button" disabled={saving} onClick={onEdit} className={`${SMALL} text-lira-text`}><Pencil className="w-3 h-3" aria-hidden />Edit</button>
      <button type="button" disabled={saving} onClick={() => { void confirmDelete(); }} className={`${SMALL} text-red-600`}><Trash2 className="w-3 h-3" aria-hidden />Delete</button>
    </>
  );
  return (
    <>
      <EntryCard entry={mine} changes={changes} person={person} actions={actions} />
      {(save.kind === 'error' || save.kind === 'conflict') && <li className="list-none"><SaveProblems save={save} onLoadNewer={onLoadNewer} /></li>}
    </>
  );
}

/** One line asking for my note when I have none yet and others already wrote theirs. */
export function WritePrompt({ name, day, onWrite }: { name: string; day: string; onWrite: () => void }) {
  return (
    <section aria-label="Write your note" className="border border-lira-border rounded-lg p-3 flex items-center gap-3">
      <Avatar initials={initialsOf(name)} size="md" title={name} />
      <p className="flex-1 text-ui text-lira-text">Write your note for {dayLabel(day)}</p>
      <button type="button" onClick={onWrite} className={BUTTON}>Write</button>
    </section>
  );
}
