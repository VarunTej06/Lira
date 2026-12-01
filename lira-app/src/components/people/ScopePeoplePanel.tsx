import { useState, type FormEvent } from 'react';
import { Users } from 'lucide-react';
import { useScopePeople } from '../../hooks/useScopePeople';
import { linkPerson, linkTeam, unlinkPerson, unlinkTeam, type Outcome } from '../../utils/peopleStore';
import { Button } from '../common/Button';
import { INPUT, Problem } from '../layout/settings/peopleParts';

interface Item { id: string; name: string; note: string }

interface LinkSectionProps {
  label: string;
  noun: string;
  idPrefix: string;
  options: Item[];
  linked: Item[];
  empty: string;
  link: (id: string) => Outcome;
  unlink: (id: string) => Outcome;
  onProblem: (text: string) => void;
}

/** One list that can be linked here: a choice of what is not linked yet with an Add button, and what is linked with a Remove button each. */
function LinkSection({ label, noun, idPrefix, options, linked, empty, link, unlink, onProblem }: LinkSectionProps) {
  const [chosen, setChosen] = useState('');
  const add = (e: FormEvent) => {
    e.preventDefault();
    const r = link(chosen);
    onProblem(r.ok ? '' : r.error);
    if (r.ok) setChosen('');
  };
  const take = (id: string) => { const r = unlink(id); onProblem(r.ok ? '' : r.error); };
  return (
    <section aria-label={label} className="space-y-3">
      <h4 className="text-sm font-bold text-lira-text">{label} ({linked.length})</h4>
      {options.length > 0 && (
        <form onSubmit={add} className="flex flex-col sm:flex-row sm:items-end gap-2">
          <div className="flex-1">
            <label htmlFor={`${idPrefix}-choice`} className="block text-xs font-bold text-lira-muted uppercase mb-1">Add a {noun}</label>
            <select id={`${idPrefix}-choice`} value={chosen} onChange={e => setChosen(e.target.value)} className={INPUT}>
              <option value="">Choose a {noun}</option>
              {options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
          <Button type="submit" variant="primary" disabled={chosen === ''}>Add</Button>
        </form>
      )}
      {linked.length === 0
        ? <p className="text-xs text-lira-muted">{empty}</p>
        : (
          <ul className="divide-y divide-lira-border border border-lira-border rounded-lg">
            {linked.map(i => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3">
                <span className="font-bold text-sm text-lira-text min-w-[8rem]">{i.name}</span>
                <span className="text-xs text-lira-muted flex-1">{i.note}</span>
                <Button type="button" size="xs" variant="danger" aria-label={`Remove ${i.name}`} title={`Remove ${i.name}`} onClick={() => take(i.id)}>Remove</Button>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** The Teams and People tab of a space or project: who is linked here, and so who the assignee list offers. `owner` is the same key the stand-ups use (`space:6`, `project:<id>`). */
export function ScopePeoplePanel({ owner, title, kind }: { owner: string; title: string; kind: 'space' | 'project' }) {
  const { all, scope } = useScopePeople(owner);
  const [problem, setProblem] = useState('');
  const teamIds = new Set(scope.teams.map(t => t.id));
  const personKeys = new Set(scope.people.map(p => p.key));
  const everyone = Object.values(all.directory).sort((a, b) => a.name.localeCompare(b.name));
  const size = (memberKeys: readonly string[]) => count(memberKeys.filter(k => all.directory[k]).length, 'member', 'members');
  const nothingYet = everyone.length === 0 && all.teams.length === 0;
  return (
    <div className="flex-1 overflow-y-auto p-6" data-testid="scope-people">
      <div className="max-w-3xl space-y-6">
        <div>
          <h2 className="text-base font-bold text-lira-text flex items-center gap-2"><Users className="w-4 h-4" aria-hidden="true" /> {title}</h2>
          <p className="text-xs text-lira-muted mt-1">
            Teams and people linked here are offered when assigning tickets of this {kind}. Manage people and teams in Settings, People and teams.
          </p>
        </div>
        <Problem text={problem} />
        {nothingYet ? <p className="text-sm text-lira-muted">No people or teams yet. Add them in Settings, People and teams.</p> : (
          <>
            <LinkSection label="Teams working here" noun="team" idPrefix="scope-team" empty="No team linked yet." onProblem={setProblem}
              options={all.teams.filter(t => !teamIds.has(t.id)).map(t => ({ id: t.id, name: t.name, note: size(t.memberKeys) }))}
              linked={scope.teams.map(t => ({ id: t.id, name: t.name, note: size(t.memberKeys) }))}
              link={id => linkTeam(owner, id)} unlink={id => unlinkTeam(owner, id)} />
            <LinkSection label="People" noun="person" idPrefix="scope-person" empty="No one linked yet." onProblem={setProblem}
              options={everyone.filter(p => !personKeys.has(p.key)).map(p => ({ id: p.key, name: p.name, note: p.email }))}
              linked={scope.people.map(p => ({ id: p.key, name: p.name, note: p.email || 'No email' }))}
              link={key => linkPerson(owner, key)} unlink={key => unlinkPerson(owner, key)} />
          </>
        )}
        <section aria-label="Everyone who can be assigned here" className="space-y-2">
          <p className="text-sm font-bold text-lira-text">Everyone who can be assigned here: {count(scope.assignable.length, 'person', 'people')}</p>
          {scope.assignable.length > 0 && <ul className="flex flex-wrap gap-2">{scope.assignable.map(p => <li key={p.key} className="text-xs px-2.5 py-1 rounded-full bg-lira-blue-light text-lira-blue border border-lira-border">{p.name}</li>)}</ul>}
        </section>
      </div>
    </div>
  );
}
