import type { Issue } from '../types/issue';
import { getIssueSprint, isDone } from './sprintUtils';

/**
 * What a board shows for a sprint: that sprint's tickets, plus epics of other sprints that are still open
 * or that hold one of those tickets, so tasks keep their epic. A closed epic of an earlier sprint is history.
 */
export function ticketsOnSprintBoard(issues: Issue[], sprintKey: string): Issue[] {
  if (sprintKey === 'all') return issues;
  const inSprint = issues.filter(i => getIssueSprint(i) === sprintKey);
  const parents = new Set<number>();
  for (const i of inSprint) {
    if (i.parentId !== undefined) parents.add(i.parentId);
    if (i.epicId !== undefined) parents.add(i.epicId);
  }
  return issues.filter(i => getIssueSprint(i) === sprintKey
    || (i.type === 'epic' && (!isDone(i) || (i.id !== undefined && parents.has(i.id)))));
}
