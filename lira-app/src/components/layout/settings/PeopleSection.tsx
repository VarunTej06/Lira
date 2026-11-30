import { useState, type FormEvent } from 'react';
import { Users } from 'lucide-react';
import { usePeopleAndTeams } from '../../../hooks/usePeopleAndTeams';
import { useFocusOnMount } from '../../../hooks/useFocusOnMount';
import { loadPeople, addPerson, removePerson, teamCountOf, updatePerson, type Outcome } from '../../../utils/peopleStore';
import { carryRename } from '../../../utils/renameAssignee';
import { reportError } from '../../../utils/reportError';
import type { Person, Team } from '../../../utils/peopleSchema';
import { Button } from '../../common/Button';
import { confirmDialog } from '../../common/dialogStore';
import type { SettingsState } from './useSettingsState';
import { TeamsPanel } from './TeamsPanel';
import { INPUT, Problem } from './peopleParts';

interface FormProps { person?: Person; idPrefix: string; submitLabel: string; run: (name: string, email: string) => Outcome; onDone?: () => void; onCancel?: () => void }

/** Name and email, for adding a person or editing one; the problem is shown by the form and the form empties only when it worked. */
function PersonForm({ person, idPrefix, submitLabel, run, onDone, onCancel }: FormProps) {
  const [name, setName] = useState(person?.name ?? '');
  const [email, setEmail] = useState(person?.email ?? '');
  const [problem, setProblem] = useState('');
  const focus = useFocusOnMount<HTMLInputElement>(!!person);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const r = run(name, email);
    if (!r.ok) { setProblem(r.error); return; }
    setProblem(''); setName(''); setEmail('');
    onDone?.();
  };
  return (
    <form onSubmit={submit} className="flex flex-col sm:flex-row sm:items-end gap-2" noValidate>
      <div className="flex-1">
        <label htmlFor={`${idPrefix}-name`} className="block text-xs font-bold text-lira-muted uppercase mb-1">Name</label>
        <input id={`${idPrefix}-name`} ref={focus} type="text" value={name} onChange={e => setName(e.target.value)} className={INPUT} />
      </div>
      <div className="flex-1">
        <label htmlFor={`${idPrefix}-email`} className="block text-xs font-bold text-lira-muted uppercase mb-1">Email</label>
        <input id={`${idPrefix}-email`} type="email" value={email} onChange={e => setEmail(e.target.value)} className={INPUT} />
      </div>
      <div className="flex gap-2">
        <Button type="submit" variant="primary">{submitLabel}</Button>
        {onCancel && <Button type="button" onClick={onCancel}>Cancel</Button>}
      </div>
      <Problem text={problem} />
    </form>
  );
}

/** A new name goes onto the person's tickets too, so they stay theirs. */
function rename(person: Person, name: string, email: string): Outcome {
  const r = updatePerson(person.key, name, email);
  const saved = loadPeople().directory[person.key]?.name;
  if (r.ok && saved && saved !== person.name) carryRename(person.name, saved).catch(reportError('carry a renamed person to their tickets'));
  return r;
}

function PersonRow({ person, teams }: { person: Person; teams: readonly Team[] }) {
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState('');
  const count = teamCountOf(teams, person.key);
  const remove = async () => {
    if (!await confirmDialog({ title: `Remove ${person.name}?`, message: 'They are taken out of every team and every list of people. Tickets keep their assignee.', confirmLabel: 'Remove', tone: 'danger' })) return;
    const r = removePerson(person.key);
    setProblem(r.ok ? '' : r.error);
  };
  if (editing) {
    return <li className="p-3"><PersonForm person={person} idPrefix={`edit-${person.key}`} submitLabel="Save" run={(n, e) => rename(person, n, e)} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} /></li>;
  }
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3">
      <span className="font-bold text-sm text-lira-text min-w-[8rem]">{person.name}</span>
      <span className="text-xs text-lira-muted flex-1 break-all">{person.email || 'No email'}</span>
      <span className="text-xs text-lira-muted">{count === 1 ? '1 team' : `${count} teams`}</span>
      <Button type="button" size="xs" aria-label={`Edit ${person.name}`} onClick={() => setEditing(true)}>Edit</Button>
      <Button type="button" size="xs" variant="danger" aria-label={`Remove ${person.name}`} onClick={() => { void remove(); }}>Remove</Button>
      <Problem text={problem} />
    </li>
  );
}

/** Local edition: who can be assigned work and invited to stand-ups, and the teams they make up. */
export function PeopleSection(s: Pick<SettingsState, 'activeSection'>) {
  const { directory, teams } = usePeopleAndTeams();
  if (s.activeSection !== 'people') return null;
  const people = Object.values(directory).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="space-y-6" data-testid="people-section">
      <div>
        <h3 className="text-base font-bold text-lira-text flex items-center gap-2"><Users className="w-4 h-4" aria-hidden="true" /> People and teams</h3>
        <p className="text-xs text-lira-muted mt-1">People here are for assigning and stand-ups. Nobody signs in and no email is sent.</p>
      </div>
      <section aria-label="People" className="space-y-3">
        <h4 className="text-sm font-bold text-lira-text">People ({people.length})</h4>
        <PersonForm idPrefix="add-person" submitLabel="Add person" run={addPerson} />
        {people.length === 0
          ? <p className="text-xs text-lira-muted">No people yet. Add the first person.</p>
          : <ul className="divide-y divide-lira-border border border-lira-border rounded-lg">{people.map(p => <PersonRow key={p.key} person={p} teams={teams} />)}</ul>}
      </section>
      <TeamsPanel people={people} teams={teams} />
    </div>
  );
}
