import { useState } from 'react';
import type { Team } from '../../utils/peopleSchema';
import { PERSON_CHOICE, TEAM_CHOICE } from '../../utils/standupPeople';
import { addScopeTeam, loadScopeTeams, removeScopeTeam, type StandupScope } from '../../utils/standupUtils';
import { useResetWhen } from '../../hooks/useResetWhen';

/** The teams linked to the call's space, project or sprint, and what happens when the person adds a team or a saved person from the list. */
export function useScopeTeams(isOpen: boolean, scope: StandupScope, flash: (text: string) => void, on: { addPerson: (key: string) => void; invite: (keys: string[]) => void }) {
  const [teams, setTeams] = useState<Team[]>([]);
  const reload = () => setTeams(loadScopeTeams(scope));
  useResetWhen([isOpen, scope.id, scope.name], () => { if (isOpen) reload(); });

  const addChoice = (value: string) => {
    if (value.startsWith(PERSON_CHOICE)) { on.addPerson(value.slice(PERSON_CHOICE.length)); return; }
    const id = value.slice(TEAM_CHOICE.length);
    const r = addScopeTeam(scope, id);
    if (!r.ok) { flash(r.error); return; }
    const next = loadScopeTeams(scope);
    setTeams(next);
    on.invite(next.find(t => t.id === id)?.memberKeys ?? []);
  };
  const removeTeam = (id: string) => {
    const r = removeScopeTeam(scope, id);
    if (!r.ok) flash(r.error);
    reload();
  };
  return { teams, addChoice, removeTeam };
}
