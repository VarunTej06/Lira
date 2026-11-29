import { useMemo, useState } from 'react';
import type { Issue } from '../../types/issue';
import {
  allSprintKeys, burndown, getIssueSprint, getSprintMeta, isDone, isSprintWork, issuesInSprint, sprintPhase,
} from '../../utils/sprintUtils';
import { sprintVelocity } from '../../utils/sprintVelocity';
import { currentSprintKey, moveIssuesToSprint, sprintName } from '../../utils/sprintUtils';
import { must } from '../../utils/must';
import { useResetWhen } from '../../hooks/useResetWhen';
import { EMPTY_FILTER, type SprintFilterValue } from './sprintFilterDefaults';

/** Everything the sprint page works out from the tickets for the chosen space (or all spaces) and sprint. */
export function useSprintData(issues: Issue[], scope: 'all' | number, sprint: string) {
  const scoped = useMemo(() => issues.filter(i => isSprintWork(i) && (scope === 'all' || i.spaceId === scope)), [issues, scope]);
  const keys = useMemo(() => allSprintKeys(scoped), [scoped]);
  const list = useMemo(() => issuesInSprint(scoped, sprint), [scoped, sprint]);
  // Open tickets stranded in sprints that already ended
  const stranded = useMemo(() => scoped.filter(i => !isDone(i) && sprintPhase(getIssueSprint(i)) === 'past'), [scoped]);
  const velocity = useMemo(() => sprintVelocity(keys, scoped), [keys, scoped]);
  const burn = useMemo(() => burndown(list, sprint), [list, sprint]);
  return { scoped, keys, list, phase: sprintPhase(sprint), meta: getSprintMeta(scope, sprint), unfinished: list.filter(i => !isDone(i)), stranded, velocity, burn };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The ticked tickets and the filter of the ticket box; both start again when the sprint or space changes. */
export function useSprintSelection(sprint: string, scope: 'all' | number, list: Issue[]) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState<SprintFilterValue>(EMPTY_FILTER);
  useResetWhen([sprint, scope], () => { setSelected(new Set()); setFilter(EMPTY_FILTER); });
  const selectedIssues = list.filter(i => selected.has(must(i.id)));
  return { selected, setSelected, filter, setFilter, selectedIssues };
}

/** Moving stranded tickets to the current sprint, or the ticked ones to another sprint, with a message when done. */
export function useSprintMoves(stranded: Issue[], selectedIssues: Issue[], setSelected: (s: Set<number>) => void, flash: (msg: string) => void) {
  const rescueStranded = async () => {
    const moved = await moveIssuesToSprint(stranded, currentSprintKey());
    flash(`${plural(moved, 'stranded ticket')} moved to ${sprintName(currentSprintKey())}`);
  };
  const bulkMove = async (target: string) => {
    const moved = await moveIssuesToSprint(selectedIssues, target);
    setSelected(new Set());
    flash(`${plural(moved, 'ticket')} moved to ${sprintName(target)}`);
  };
  return { rescueStranded, bulkMove };
}
