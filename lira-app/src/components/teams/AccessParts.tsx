import { revokeGrant, setGrant, type Grant, type Level, type Member, type Team } from '../../services/accessApi';
import { BUTTON, FIELD, LEVELS } from './teamsUi';

type Change = (work: Promise<{ ok: boolean; message?: string }>) => Promise<void>;

interface GrantsListProps { org: string; grants: Grant[]; nameOf: (g: Grant) => string; change: Change }

export function GrantsList({ org, grants, nameOf, change }: GrantsListProps) {
  return (
    <ul className="divide-y divide-lira-border border border-lira-border rounded-lg" aria-label="Who has access">
      {grants.map(g => (
        <li key={g.id} className="flex items-center gap-3 px-3 py-2 text-ui">
          <span className="flex-1">{nameOf(g)}</span>
          <select aria-label={`Level of ${nameOf(g)}`} value={g.level} onChange={e => { void change(setGrant(org, { ...g, level: e.target.value as Level })); }} className={FIELD}>{LEVELS.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</select>
          <button type="button" onClick={() => { void change(revokeGrant(org, g.id)); }} className="rounded px-2 py-1 border border-lira-border hover:bg-gray-50">Remove access</button>
        </li>
      ))}
    </ul>
  );
}

interface GrantFormProps {
  teams: Team[]; members: Member[]; subject: string; setSubject: (s: string) => void;
  level: Level; setLevel: (l: Level) => void; onSubmit: (e: React.FormEvent) => void;
}

export function GrantForm({ teams, members, subject, setSubject, level, setLevel, onSubmit }: GrantFormProps) {
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2" aria-label="Give access">
      <label className="flex flex-col gap-1 text-ui">Person or team
        <select required value={subject} onChange={e => setSubject(e.target.value)} className={`${FIELD} min-w-56`}>
          <option value="">Choose</option>
          <optgroup label="Teams">{teams.map(t => <option key={t.id} value={`team:${t.id}`}>{t.name}</option>)}</optgroup>
          <optgroup label="People">{members.filter(m => m.role !== 'owner' && m.role !== 'admin').map(m => <option key={m.userId} value={`user:${m.userId}`}>{m.name}</option>)}</optgroup>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-ui">Level<select value={level} onChange={e => setLevel(e.target.value as Level)} className={FIELD}>{LEVELS.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</select></label>
      <button type="submit" className={BUTTON}>Give access</button>
    </form>
  );
}
