import { useMemo } from 'react';
import { useIssuesBySpace, useAllIssues } from '../../hooks/useIssues';
import { usePlannedSprints } from '../../hooks/usePlannedSprints';
import { allSprintKeys } from '../../utils/sprintUtils';
import { ticketsOnSprintBoard } from '../../utils/boardSprint';
import { sprintCounts } from '../../utils/sprintCounts';
import { NO_ISSUES } from '../../utils/emptyLists';

/** The tickets and sprint lists the app shell hands to the sidebar and the pages. */
export function useAppIssues(activeSpaceId: number | undefined, sprintFilter: string) {
  const spaceIssues = useIssuesBySpace(activeSpaceId) ?? NO_ISSUES;
  const allIssues = useAllIssues() ?? NO_ISSUES;
  const plannedSprints = usePlannedSprints();
  const spaceSprintKeys = useMemo(() => allSprintKeys(spaceIssues, plannedSprints), [spaceIssues, plannedSprints]);
  const globalSprintKeys = useMemo(() => allSprintKeys(allIssues, plannedSprints), [allIssues, plannedSprints]);
  const globalSprintCounts = useMemo(() => sprintCounts(allIssues, globalSprintKeys), [globalSprintKeys, allIssues]);
  // Board / List / Calendar / Summary see the chosen sprint (open epics and epics holding those tickets stay visible so grouping still works)
  const issues = useMemo(
    () => ticketsOnSprintBoard(spaceIssues, sprintFilter),
    [spaceIssues, sprintFilter]
  );
  const everyIssue = allIssues.length > 0 ? allIssues : issues;
  return { allIssues, issues, everyIssue, spaceSprintKeys, globalSprintKeys, globalSprintCounts };
}
