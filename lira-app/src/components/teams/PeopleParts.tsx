import { useState } from 'react';
import { invite, updateMember, revokeInvitation, type AssignableRole, type CreatedInvitation, type Invitation, type Level, type Member, type Shares, type Team } from '../../services/accessApi';
import { initialsOf } from '../../utils/accessRows';
import { Avatar } from '../common/Avatar';
import { BUTTON, FIELD, LEVELS, ROLES } from './teamsUi';

const SHARE_SWITCHES: readonly [keyof Shares, string][] = [['projects', 'Linked projects'], ['roadmaps', 'Linked roadmaps'], ['dashboards', 'Dashboards of this space only'], ['sprints', 'Sprints']];
const QUIET = 'rounded px-2 py-1 text-ui border border-lira-border text-lira-text hover:bg-gray-50';

export interface SpaceChoice { id: number; name: string }

interface InviteFormProps {
  org: string; teams: Team[]; spaces: SpaceChoice[]; reload: () => void;
  setProblem: (message: string) => void; setCreated: (created: CreatedInvitation | null) => void;
}

/** The form that invites one person, to the whole organisation or to one space, and the line that says what the chosen role can do. */
export function InviteForm({ org, teams, spaces, reload, setProblem, setCreated }: InviteFormProps) {
  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<AssignableRole>('member');
  const [teamId, setTeamId] = useState('');
  const [spaceId, setSpaceId] = useState('');
  const [level, setLevel] = useState<Level>('edit');
  const [shares, setShares] = useState<Shares>({ projects: true, roadmaps: true, dashboards: true, sprints: true });
  const [busy, setBusy] = useState(false);
  const roles = spaceId ? ROLES.filter(r => r.value !== 'admin') : ROLES; // an Admin has every space already

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setProblem(''); setCreated(null);
    const r = await invite(org, { email: email.trim(), role: inviteRole, ...(teamId ? { teamId } : {}), ...(spaceId ? { spaceId: Number(spaceId), level, shares } : {}) });
    setBusy(false);
    if (!r.ok) { setProblem(r.fields?.email ?? r.message); return; }
    setCreated(r.data); setEmail(''); reload();
  };

  return (
    <>
      <form onSubmit={e => { void send(e); }} className="flex flex-wrap items-end gap-2" aria-label="Invite someone">
        <label className="flex flex-col gap-1 text-ui">Email<input type="email" required value={email} onChange={e => setEmail(e.target.value)} className={`${FIELD} w-64`} /></label>
        <label className="flex flex-col gap-1 text-ui">Role
          <select value={inviteRole} onChange={e => setInviteRole(e.target.value as AssignableRole)} className={FIELD}>{roles.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1 text-ui">Space (optional)
          <select value={spaceId} onChange={e => { setSpaceId(e.target.value); if (e.target.value && inviteRole === 'admin') setInviteRole('member'); }} className={FIELD}>
            <option value="">Whole organisation</option>{spaces.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        {spaceId && (
          <label className="flex flex-col gap-1 text-ui">Access to the space
            <select value={level} onChange={e => setLevel(e.target.value as Level)} className={FIELD}>{LEVELS.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</select>
          </label>
        )}
        {spaceId && (
          <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1 text-ui w-full border border-lira-border rounded px-3 py-2">
            <legend className="px-1 text-lira-muted">Besides its tickets and comments, they also see</legend>
            {SHARE_SWITCHES.map(([key, label]) => (
              <label key={key} className="flex items-center gap-1.5"><input type="checkbox" checked={shares[key]} onChange={e => setShares({ ...shares, [key]: e.target.checked })} />{label}</label>
            ))}
          </fieldset>
        )}
        <label className="flex flex-col gap-1 text-ui">Team (optional)
          <select value={teamId} onChange={e => setTeamId(e.target.value)} className={FIELD}><option value="">No team</option>{teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        </label>
        <button type="submit" disabled={busy} className={BUTTON}>{busy ? 'Inviting' : 'Invite'}</button>
      </form>
      <p className="text-ui text-lira-muted -mt-4">{ROLES.find(r => r.value === inviteRole)?.help}.</p>
    </>
  );
}

interface PendingProps { org: string; invitations: Invitation[]; spaces: SpaceChoice[]; act: Act }

export type Act = (work: () => Promise<{ ok: boolean; message?: string }>) => Promise<void>;

export function PendingInvitations({ org, invitations, spaces, act }: PendingProps) {
  return (
    <section aria-label="Pending invitations">
      <h3 className="text-sm font-bold mb-2">Waiting to join</h3>
      <ul className="divide-y divide-lira-border border border-lira-border rounded-lg">
        {invitations.map(i => (
          <li key={i.id} className="flex items-center gap-3 px-3 py-2 text-ui">
            <span className="flex-1">{i.email}</span>
            <span className="text-lira-muted capitalize">{i.role}{i.spaceId !== null && ` · ${spaces.find(s => s.id === i.spaceId)?.name ?? 'a space'} (${i.level})`}</span>
            <button type="button" onClick={() => { void act(() => revokeInvitation(org, i.id)); }} className={QUIET}>Cancel invitation</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface MemberRowProps {
  org: string; m: Member; teams: Team[]; isOwner: boolean; selectedId?: string; reach?: Record<string, string>;
  onOpen?: (userId: string) => void; act: Act; onRemove: (m: Member) => void;
}

export function MemberRow({ org, m, teams, isOwner, selectedId, reach, onOpen, act, onRemove }: MemberRowProps) {
  return (
    <li aria-current={m.userId === selectedId ? 'true' : undefined} className={`flex flex-wrap items-center gap-3 px-3 py-2.5 text-ui ${m.userId === selectedId ? 'bg-lira-blue-light' : ''}`}>
      <Avatar initials={initialsOf(m.name, m.email)} size="lg" />
      <span className="flex-1 min-w-40">{onOpen ? <button type="button" onClick={() => onOpen(m.userId)} className="underline text-left font-bold">{m.name}</button> : <strong>{m.name}</strong>}<br /><span className="text-lira-muted">{m.email}</span>{reach && <><br /><span className="text-2xs text-lira-muted">{[...teams.filter(t => m.teamIds.includes(t.id)).map(t => t.name), reach[m.userId]].filter(Boolean).join(' · ')}</span></>}</span>
      {m.role === 'owner' ? <span className="font-bold">Owner</span> : isOwner ? (
        <select aria-label={`Role of ${m.name}`} value={m.role} onChange={e => { void act(() => updateMember(org, m.userId, { role: e.target.value as AssignableRole })); }} className={FIELD}>
          {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      ) : <span className="capitalize">{m.role}</span>}
      {isOwner && m.role === 'admin' && (
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={m.manageAccess} onChange={e => { void act(() => updateMember(org, m.userId, { manageAccess: e.target.checked })); }} /> Can manage people and access</label>
      )}
      {m.role !== 'owner' && <button type="button" onClick={() => { onRemove(m); }} className={QUIET}>Remove</button>}
    </li>
  );
}
