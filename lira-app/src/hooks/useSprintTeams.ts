import { useCallback, useEffect, useState } from 'react';
import type { Team } from '../utils/peopleSchema';
import { onPeopleChanged } from '../utils/peopleStore';
import { loadScopeTeams } from '../utils/standupUtils';
import { useResetWhen } from './useResetWhen';

/** The teams linked to a sprint's call (the same ones its stand-up invites), read again when teams or links change. */
export function useSprintTeams(sprint: string, scope: 'all' | number): Team[] {
  const read = useCallback(
    () => loadScopeTeams({ type: 'sprint', id: `sprint:${sprint}:${scope}`, name: sprint, sprint, spaceId: scope === 'all' ? undefined : scope }),
    [sprint, scope],
  );
  const [teams, setTeams] = useState(read);
  useResetWhen([read], () => setTeams(read()));
  useEffect(() => onPeopleChanged(() => setTeams(read())), [read]);
  return teams;
}
