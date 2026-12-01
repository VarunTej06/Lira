import { useMemo, useState } from 'react';
import type { Issue } from '../../types/issue';
import {
  type StandupScope, type TeamMember,
  loadDirectory, saveDirectory, teamFromIssues, loadScopeExtras, addScopeExtra, removeScopeExtra,
} from '../../utils/standupUtils';
import { addChoices, mergeMembers } from '../../utils/standupPeople';
import { loadPeople } from '../../utils/peopleStore';
import { useResetWhen } from '../../hooks/useResetWhen';
import { EMAIL_RE } from './standupShared';
import { useScopeTeams } from './useScopeTeams';

/** Who is on the call: people from the tickets plus those added by hand, who is ticked for the invite, and their saved details. */
export function useStandupTeam(isOpen: boolean, scope: StandupScope, scoped: Issue[], flash: (text: string) => void) {
  const [dir, setDir] = useState<Record<string, TeamMember>>({});
  const [extras, setExtras] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');

  useResetWhen([isOpen, scope.id, scope.name], () => {
    if (!isOpen) return;
    setDir(loadDirectory());
    setExtras(loadScopeExtras(scope));
  });

  const invite = (keys: string[]) => setSelected(prev => new Set([...prev, ...keys]));
  const addSaved = (key: string) => {
    addScopeExtra(scope, key);
    setExtras(loadScopeExtras(scope));
    invite([key]);
  };
  const { teams, addChoice, removeTeam } = useScopeTeams(isOpen, scope, flash, { addPerson: addSaved, invite });

  // A person on the tickets, added by hand or in a linked team is listed once.
  const members: TeamMember[] = useMemo(
    () => mergeMembers(teamFromIssues(scoped, dir), [...extras, ...teams.flatMap(t => t.memberKeys)].map(k => dir[k]).filter((m): m is TeamMember => !!m)),
    [scoped, dir, extras, teams],
  );
  const choices = useMemo(() => addChoices(loadPeople().teams, teams, dir, members), [teams, dir, members]);

  // Everyone is invited by default; the person can untick people
  useResetWhen([members], () => {
    setSelected(prev => {
      const next = new Set(prev);
      members.forEach(m => { if (!prev.has(m.key) && !(prev.size > 0 && prev.has('__init'))) next.add(m.key); });
      next.add('__init');
      return next;
    });
  });

  const invited = members.filter(m => selected.has(m.key));
  const invitedEmails = invited.map(m => m.email).filter(e => EMAIL_RE.test(e));
  const missingEmail = invited.filter(m => !EMAIL_RE.test(m.email));

  const toggleMember = (key: string) => setSelected(prev => { const n = new Set(prev); if (n.has(key)) n.delete(key); else n.add(key); return n; });

  const updateMember = (m: TeamMember, patch: Partial<TeamMember>) => {
    const next = { ...dir, [m.key]: { ...m, ...patch } };
    setDir(next);
    saveDirectory(next);
  };

  const addExtra = () => {
    const email = newEmail.trim();
    if (!EMAIL_RE.test(email)) { flash('Enter a valid email address'); return; }
    const next = { ...dir, [email]: { key: email, name: newName.trim() || email.split('@')[0], email } };
    setDir(next);
    saveDirectory(next);
    addScopeExtra(scope, email);
    setExtras(loadScopeExtras(scope));
    setSelected(prev => new Set(prev).add(email));
    setNewName(''); setNewEmail('');
  };

  const removeExtra = (key: string) => {
    removeScopeExtra(scope, key);
    setExtras(loadScopeExtras(scope));
  };

  return {
    dir, members, teams, choices, addChoice, removeTeam, invited, invitedEmails, missingEmail, extras, selected,
    newName, setNewName, newEmail, setNewEmail, toggleMember, updateMember, addExtra, removeExtra,
  };
}
