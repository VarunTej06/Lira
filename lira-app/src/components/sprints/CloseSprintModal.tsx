import type React from 'react';
import { useState } from 'react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { celebrate } from '../../utils/celebrate';
import type { Issue } from '../../types/issue';
import {
  completeSprint, followingSprint, getSprintMeta, isDone, setSprintMeta, sprintLabel, sprintName, sprintStart, type Retro,
} from '../../utils/sprintUtils';
import { reportError } from '../../utils/reportError';
import { isHosted } from '../../utils/edition';
import { useResetWhen } from '../../hooks/useResetWhen';

interface CloseSprintModalProps {
  isOpen: boolean;
  onClose: () => void;
  sprint: string;
  scope: 'all' | number;
  /** The tickets of this sprint in the current scope. */
  list: Issue[];
  keys: string[];
  /** Called after saving, with a short message to show. */
  onSaved: (message: string) => void;
}

const lines = (text: string) => text.split('\n').map(l => l.trim()).filter(Boolean);
const toText = (xs: string[]) => xs.join('\n');

function RetroArea({ id, label, value, onChange, placeholder }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-lira-muted mb-1.5 uppercase tracking-wide">{label}</label>
      <textarea
        id={id}
        value={value}
        onChange={e => onChange(e.target.value)}
        rows={3}
        placeholder={placeholder}
        className="w-full text-sm border border-lira-border rounded-xl px-3 py-2 focus:outline-none focus:border-lira-blue bg-white resize-y"
      />
    </div>
  );
}

interface CarrySummaryProps { list: Issue[]; unfinished: Issue[]; target: string; later: string[]; onTarget: (k: string) => void }

function CarrySummary({ list, unfinished, target, later, onTarget }: CarrySummaryProps) {
  return (
    <div className="rounded-xl border border-lira-border bg-gray-50 px-4 py-3 text-sm text-lira-text space-y-2">
      <p>
        <strong>{list.length - unfinished.length}</strong> of {list.length} ticket{list.length === 1 ? '' : 's'} done.
        {unfinished.length > 0
          ? <> <strong>{unfinished.length}</strong> unfinished ticket{unfinished.length === 1 ? '' : 's'} will be carried over.</>
          : ' Nothing to carry over.'}
      </p>
      {unfinished.length > 0 && (
        <label className="flex items-center gap-2 text-xs text-lira-muted">
          Carry over to
          <select
            value={target}
            onChange={e => onTarget(e.target.value)}
            className="text-sm border border-lira-border rounded-lg px-2 py-1 bg-white text-lira-text cursor-pointer"
            aria-label="Carry unfinished tickets over to"
          >
            {Array.from(new Set([target, ...later])).map(k => <option key={k} value={k}>{sprintName(k)}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

/**
 * Closes a sprint: unfinished tickets are carried over to the sprint you pick, and the retrospective
 * (what went well, what didn't, actions) is saved with the sprint. A closed sprint can reopen this to edit its retro.
 */
export const CloseSprintModal: React.FC<CloseSprintModalProps> = ({ isOpen, onClose, sprint, scope, list, keys, onSaved }) => {
  const meta = getSprintMeta(scope, sprint);
  const closed = !!meta.completedAt;
  const unfinished = list.filter(i => !isDone(i));
  const later = keys.filter(k => sprintStart(k) > sprintStart(sprint));
  const [target, setTarget] = useState(followingSprint(sprint, keys));
  const [well, setWell] = useState('');
  const [didnt, setDidnt] = useState('');
  const [actions, setActions] = useState('');
  const [busy, setBusy] = useState(false);

  useResetWhen([isOpen, sprint, scope, keys], () => {
    if (!isOpen) return;
    const r = getSprintMeta(scope, sprint).retro;
    setTarget(followingSprint(sprint, keys));
    setWell(toText(r?.wentWell ?? []));
    setDidnt(toText(r?.didnt ?? []));
    setActions(toText((r?.actions ?? []).map(a => a.text)));
    setBusy(false);
  });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const previous = getSprintMeta(scope, sprint).retro?.actions ?? [];
    const retro: Retro = {
      wentWell: lines(well),
      didnt: lines(didnt),
      // an action that was already ticked stays ticked when the text is unchanged
      actions: lines(actions).map(text => ({ text, done: previous.some(a => a.text === text && a.done) })),
      savedAt: new Date().toISOString(),
    };
    const hasRetro = retro.wentWell.length + retro.didnt.length + retro.actions.length > 0;
    let moved = 0;
    if (!closed) {
      try { moved = await completeSprint(list, sprint, scope, target, hasRetro ? retro : undefined); } catch (error) { reportError('close the sprint')(error); setBusy(false); return; } // the person was told why
      celebrate('sprint');
    }
    if (hasRetro && (closed || !isHosted())) setSprintMeta(scope, sprint, { retro });
    onSaved(
      closed
        ? 'Retrospective saved'
        : `${sprintName(sprint)} closed${moved ? ` · ${moved} unfinished ticket${moved > 1 ? 's' : ''} carried over to ${sprintName(target)}` : ''}${hasRetro ? ' · retrospective saved' : ''}`,
    );
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={closed ? `Retrospective · ${sprintLabel(sprint)}` : `Close ${sprintName(sprint)}`} size="lg">
      <form onSubmit={save} className="p-6 space-y-5">
        {!closed && <CarrySummary list={list} unfinished={unfinished} target={target} later={later} onTarget={setTarget} />}

        <p className="text-xs text-lira-muted">One point per line. The retrospective is saved with the sprint and is optional.</p>
        <RetroArea id="retro-well" label="What went well" value={well} onChange={setWell} placeholder="Pairing on the hard tickets…" />
        <RetroArea id="retro-didnt" label="What didn't" value={didnt} onChange={setDidnt} placeholder="Scope grew after day two…" />
        <RetroArea id="retro-actions" label="Actions for next sprint" value={actions} onChange={setActions} placeholder="Freeze scope after the first day" />

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{closed ? 'Save retrospective' : 'Close sprint'}</Button>
        </div>
      </form>
    </Modal>
  );
};
