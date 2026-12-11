import { useId, useState } from 'react';
import { useResetWhen } from '../../hooks/useResetWhen';
import type { EntryText, StandupEntry } from '../../services/standupsApi';
import { draftOf, draftProblem, emptyDraft, NOTE_MAX, sameDraft } from '../../utils/standupEntries';
import { confirmDialog } from '../common/dialogStore';
import { BUTTON, FIELD } from '../teams/teamsUi';
import type { SaveState } from './useStandupEntries';

interface Props {
  mine: StandupEntry | undefined;
  /** Changes when the day, the scope or the saved version changes: the draft starts again from what is saved. */
  resetKey: string;
  /** False until the notes have loaded, so a save never goes out without knowing whether a note exists. */
  ready: boolean;
  save: SaveState;
  onSave: (draft: EntryText) => void;
  onDelete: () => void;
  onLoadNewer: () => void;
}

const FIELDS = [
  { id: 'done', label: 'Done', hint: 'What you finished' },
  { id: 'doing', label: 'Doing', hint: 'What you will work on' },
  { id: 'blockers', label: 'Blockers', hint: 'What is in your way' },
] as const;

function statusText(save: SaveState): string {
  if (save.kind === 'saving') return 'Saving';
  return save.kind === 'saved' ? `Saved at ${save.at}` : '';
}

/** My note for the day: three plain-text fields, Save, and Delete once a note exists. The text is never rendered as HTML. */
export function StandupEntryForm({ mine, resetKey, ready, save, onSave, onDelete, onLoadNewer }: Props) {
  const [draft, setDraft] = useState<EntryText>(emptyDraft);
  const prefix = useId();
  useResetWhen([resetKey], () => setDraft(draftOf(mine)));

  const problem = draftProblem(draft);
  const untouched = sameDraft(draft, emptyDraft());
  const saving = save.kind === 'saving';
  const unchanged = mine !== undefined && sameDraft(draft, draftOf(mine));
  const confirmDelete = async () => {
    if (await confirmDialog({ title: 'Delete your note for this day?', message: 'It disappears for everyone who can see these notes.', confirmLabel: 'Delete', tone: 'danger' })) onDelete();
  };

  return (
    <section aria-label="My entry" className="border border-lira-border rounded-lg p-3 space-y-3">
      <header className="flex items-baseline gap-3">
        <h3 className="flex-1 text-sm font-bold text-lira-text">My entry</h3>
        <p role="status" className="text-ui text-lira-muted">{statusText(save)}</p>
      </header>
      {FIELDS.map(f => (
        <div key={f.id} className="grid gap-1 sm:grid-cols-[6rem_1fr] sm:items-start">
          <label htmlFor={`${prefix}-${f.id}`} className="text-ui font-bold text-lira-text sm:pt-1">{f.label}</label>
          <textarea id={`${prefix}-${f.id}`} rows={2} placeholder={f.hint} value={draft[f.id]} onChange={e => setDraft({ ...draft, [f.id]: e.target.value })} className={`${FIELD} w-full`} />
        </div>
      ))}
      {problem && !untouched && <p role="alert" className="text-ui text-red-600">{problem}</p>}
      {save.kind === 'error' && <p role="alert" className="text-ui text-red-600">{save.message}</p>}
      {save.kind === 'conflict' && (
        <p role="alert" className="text-ui text-red-600">This note was changed in another window. <button type="button" onClick={onLoadNewer} className="underline">Load the newer one</button></p>
      )}
      <div className="flex justify-end gap-2">
        {mine && <button type="button" disabled={saving} onClick={() => { void confirmDelete(); }} className="rounded px-3 py-1.5 text-ui border border-lira-border text-red-600 disabled:opacity-60">Delete</button>}
        <button type="button" disabled={!ready || saving || !!problem || unchanged} onClick={() => onSave(draft)} className={BUTTON}>{saving ? 'Saving' : 'Save'}</button>
      </div>
      <p className="text-3xs text-lira-muted">Plain text, up to {NOTE_MAX} characters in each. At least one of the three.</p>
    </section>
  );
}
