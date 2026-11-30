import { useState, type FormEvent } from 'react';
import { useFocusOnMount } from '../../../hooks/useFocusOnMount';
import { createTeam, removeTeam, renameTeam, setTeamMembers, type Outcome } from '../../../utils/peopleStore';
import type { Person, Team } from '../../../utils/peopleSchema';
import { Button } from '../../common/Button';
import { confirmDialog } from '../../common/dialogStore';
import { INPUT, Problem } from './peopleParts';

interface NameFormProps { id: string; label: string; initial: string; submitLabel: string; run: (name: string) => Outcome; onDone?: () => void; onCancel?: () => void }

/** One name field and its button: a new team, or a team's new name. */
function NameForm({ id, label, initial, submitLabel, run, onDone, onCancel }: NameFormProps) {
  const [name, setName] = useState(initial);
  const [problem, setProblem] = useState('');
  const focus = useFocusOnMount<HTMLInputElement>(!!onCancel);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const r = run(name);
    if (!r.ok) { setProblem(r.error); return; }
    setProblem(''); setName(initial);
    onDone?.();
  };
  return (
    <form onSubmit={submit} className="flex flex-col sm:flex-row sm:items-end gap-2" noValidate>
      <div className="flex-1">
        <label htmlFor={id} className="block text-xs font-bold text-lira-muted uppercase mb-1">{label}</label>
        <input id={id} ref={focus} type="text" value={name} onChange={e => setName(e.target.value)} className={INPUT} />
      </div>
      <div className="flex gap-2">
        <Button type="submit" variant="primary">{submitLabel}</Button>
        {onCancel && <Button type="button" onClick={onCancel}>Cancel</Button>}
      </div>
      <Problem text={problem} />
    </form>
  );
}

function MemberPicker({ team, people }: { team: Team; people: readonly Person[] }) {
  const [problem, setProblem] = useState('');
  const toggle = (key: string, on: boolean) => {
    const r = setTeamMembers(team.id, on ? [...team.memberKeys, key] : team.memberKeys.filter(k => k !== key));
    setProblem(r.ok ? '' : r.error);
  };
  return (
    <fieldset className="border border-lira-border rounded-lg p-3 space-y-1.5">
      <legend className="px-1 text-xs font-bold text-lira-muted">Members of {team.name}</legend>
      {people.length === 0 && <p className="text-xs text-lira-muted">Add people first, then choose who is in this team.</p>}
      {people.map(p => (
        <label key={p.key} className="flex items-center gap-2 text-sm text-lira-text">
          <input type="checkbox" checked={team.memberKeys.includes(p.key)} onChange={e => toggle(p.key, e.target.checked)} />
          {p.name}
        </label>
      ))}
      <Problem text={problem} />
    </fieldset>
  );
}

function TeamRow({ team, people }: { team: Team; people: readonly Person[] }) {
  const [renaming, setRenaming] = useState(false);
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState('');
  const remove = async () => {
    if (!await confirmDialog({ title: `Remove ${team.name}?`, message: 'The people stay. The team is taken out of every list that uses it.', confirmLabel: 'Remove', tone: 'danger' })) return;
    const r = removeTeam(team.id);
    setProblem(r.ok ? '' : r.error);
  };
  const count = team.memberKeys.length;
  return (
    <li className="p-3 space-y-2">
      {renaming
        ? <NameForm id={`rename-${team.id}`} label="Team name" initial={team.name} submitLabel="Save" run={n => renameTeam(team.id, n)} onDone={() => setRenaming(false)} onCancel={() => setRenaming(false)} />
        : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-bold text-sm text-lira-text min-w-[8rem]">{team.name}</span>
            <span className="text-xs text-lira-muted flex-1">{count === 1 ? '1 member' : `${count} members`}</span>
            <Button type="button" size="xs" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide members' : 'Members'}</Button>
            <Button type="button" size="xs" aria-label={`Rename ${team.name}`} onClick={() => setRenaming(true)}>Rename</Button>
            <Button type="button" size="xs" variant="danger" aria-label={`Remove ${team.name}`} onClick={() => { void remove(); }}>Remove</Button>
          </div>
        )}
      <Problem text={problem} />
      {open && <MemberPicker team={team} people={people} />}
    </li>
  );
}

/** The teams: a name, who is in each, rename and remove. */
export function TeamsPanel({ people, teams }: { people: readonly Person[]; teams: readonly Team[] }) {
  return (
    <section aria-label="Teams" className="space-y-3">
      <h4 className="text-sm font-bold text-lira-text">Teams ({teams.length})</h4>
      <NameForm id="new-team-name" label="New team" initial="" submitLabel="Add team" run={createTeam} />
      {teams.length === 0
        ? <p className="text-xs text-lira-muted">No teams yet.</p>
        : <ul className="divide-y divide-lira-border border border-lira-border rounded-lg">{teams.map(t => <TeamRow key={t.id} team={t} people={people} />)}</ul>}
    </section>
  );
}
