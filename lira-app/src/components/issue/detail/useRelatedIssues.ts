import type { Issue } from '../../../types/issue';
import { useAllIssues, useChildIssues, useIssue, useIssuesBySpace } from '../../../hooks/useIssues';
import { NO_ISSUES } from '../../../utils/emptyLists';
import { relatedTickets } from './ticketDraft';

/** The tickets around the open one, read reactively from the database: children, parent, same-space tickets, blockers and what it blocks. */
export function useRelatedIssues(local: Issue | null, parentIssue: Issue | null | undefined) {
  const childIssues = useChildIssues(local?.id) ?? NO_ISSUES;
  const parentFromDb = useIssue(local?.parentId ?? local?.epicId);
  const resolvedParent = parentIssue ?? parentFromDb ?? null;
  const spaceIssues = useIssuesBySpace(local?.spaceId) ?? NO_ISSUES;
  const everyIssue = useAllIssues() ?? NO_ISSUES;
  // what blocks this ticket, what waits on it, and which tickets could be its parent (by the hierarchy)
  const { blockers, blocking, eligibleParents } = relatedTickets(local, everyIssue, spaceIssues);
  return { childIssues, parentFromDb, resolvedParent, spaceIssues, everyIssue, blockers, blocking, eligibleParents };
}
