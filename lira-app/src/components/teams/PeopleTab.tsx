import { useState } from 'react';
import { removeMember, inviteLink, type CreatedInvitation, type Invitation, type Member, type Team } from '../../services/accessApi';
import { useSpaceChoices } from '../../hooks/useSpaceChoices';
import { confirmDialog } from '../common/dialogStore';
import { FIELD } from './teamsUi';
import { InviteForm, MemberRow, PendingInvitations } from './PeopleParts';

interface Props { org: string; role: string; members: Member[]; teams: Team[]; invitations: Invitation[]; reload: () => void; /** When given, a person's name opens their own page. */ onOpen?: (userId: string) => void; /** A line about how much each person reaches, by user id. */ reach?: Record<string, string>; selectedId?: string }

/** Who is in the organisation, and who has been invited. The owner changes roles; the Owner and permitted Admins invite and remove. */
export function PeopleTab({ org, role, members, teams, invitations, reload, onOpen, reach, selectedId }: Props) {
  const isOwner = role === 'owner';
  const spaces = useSpaceChoices(org);
  const [created, setCreated] = useState<CreatedInvitation | null>(null);
  const [problem, setProblem] = useState('');

  const act = async (work: () => Promise<{ ok: boolean; message?: string }>) => {
    setProblem('');
    const r = await work();
    if (r.ok) reload(); else setProblem(r.message ?? 'Something went wrong.');
  };

  const remove = async (m: Member) => {
    if (await confirmDialog({ title: `Remove ${m.name}?`, message: 'They lose all access to this organisation. Their account is not deleted.', confirmLabel: 'Remove', tone: 'danger' })) await act(() => removeMember(org, m.userId));
  };

  return (
    <div className="space-y-6">
      <InviteForm org={org} teams={teams} spaces={spaces} reload={reload} setProblem={setProblem} setCreated={setCreated} />

      {problem && <p role="alert" className="text-ui text-red-600">{problem}</p>}
      {created && (
        <div role="status" className="border border-lira-border rounded-lg p-3 text-ui space-y-1.5">
          {created.emailed
            ? <p>An invitation email was sent to <strong>{created.email}</strong>.</p>
            : <p>Email is not connected yet, so nothing was sent. Copy this link and send it to <strong>{created.email}</strong> yourself. It works once, for that address, and shows only now.</p>}
          {!created.emailed && <input readOnly aria-label="Invitation link" value={inviteLink(created.token, window.location.origin)} onFocus={e => e.currentTarget.select()} className={`${FIELD} w-full`} />}
        </div>
      )}

      {invitations.length > 0 && <PendingInvitations org={org} invitations={invitations} spaces={spaces} act={act} />}

      <section aria-label="People">
        <h3 className="text-sm font-bold mb-2">People ({members.length})</h3>
        <ul className="divide-y divide-lira-border border border-lira-border rounded-lg">
          {members.map(m => <MemberRow key={m.userId} org={org} m={m} teams={teams} isOwner={isOwner} selectedId={selectedId} reach={reach} onOpen={onOpen} act={act} onRemove={remove} />)}
        </ul>
      </section>
    </div>
  );
}
