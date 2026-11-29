import { useCallback, useState } from 'react';
import type { Issue } from '../../../types/issue';
import { hasCommentContent, NO_COMMENT_DRAFT, type CommentDraft } from '../commentUtils';
import { useResetWhen } from '../../../hooks/useResetWhen';

import { useRelatedIssues } from './useRelatedIssues';
import { useTicketEdits, useTicketWrites } from './useTicketEdits';
import { useSaveTicket } from './useSaveTicket';
import { useDetailMenus } from './useDetailMenus';
import { useIssueDraft } from './useIssueDraft';


import { useCloseGuard } from './useCloseGuard';
import { useCommentActions } from './useCommentActions';
import { childStats, lookFor, isDirty } from './ticketDraft';

export interface IssueDetailModalProps {
  issue: Issue | null;
  onClose: () => void;
  onNavigateToIssue?: (issue: Issue) => void;
  parentIssue?: Issue | null;
}

/** All the state and actions of the ticket popup: the edited copy of the ticket, saving, children, comments, deleting. */
export function useIssueDetail(props: IssueDetailModalProps) {
  const { issue, onClose, onNavigateToIssue, parentIssue } = props;
  const draft = useIssueDraft(issue);
  const { local, setLocal, setEditingTitle, titleVal, descVal, detachChildren, setDetachChildren } = draft;
  const menus = useDetailMenus();
  const related = useRelatedIssues(local, parentIssue);
  const { childIssues, spaceIssues } = related;

  // A comment that is being written and not saved yet; another ticket starts with an empty box
  const [commentDraft, setCommentDraft] = useState<CommentDraft>(NO_COMMENT_DRAFT);
  useResetWhen([issue?.id], () => setCommentDraft(NO_COMMENT_DRAFT));
  const unsentComment = hasCommentContent(commentDraft.html, commentDraft.files);

  // Has anything been changed since the ticket was opened? An unsaved comment counts.
  const dirty = isDirty(issue, local, titleVal, descVal, detachChildren) || unsentComment;

  // Closing (X, outside click, Escape) asks first when there are unsaved changes
  const { requestClose, dirtyRef } = useCloseGuard(dirty, onClose);

  const edits = useTicketEdits({ local, setLocal, spaceIssues, childIssues, setDetachChildren });
  const writes = useTicketWrites(local, onClose, menus.setShowDeleteConfirm);

  // Leaving the title box keeps the text as part of the draft; it is saved with everything else
  const handleTitleSave = useCallback(async () => {
    setEditingTitle(false);
  }, [setEditingTitle]);

  const { handleAddComment, handleEditComment } = useCommentActions(local, setLocal);

  const handleSaveChanges = useSaveTicket({
    local, issue, titleVal, descVal, detachChildren, childIssues, onClose, dirtyRef, unsentComment, commentDraft, setCommentDraft, addComment: handleAddComment,
  });

  if (!local) return null;

  return {
    issue,
    onClose: requestClose,
    dirty,
    onNavigateToIssue,
    parentIssue,
    ...draft,
    ...menus,
    ...related,
    ...edits,
    ...writes,
    ...lookFor(local),
    ...childStats(childIssues),
    local,
    commentDraft,
    setCommentDraft,
    handleTitleSave,
    handleSaveChanges,
    handleAddComment,
    handleEditComment,
  };
}

export type IssueDetailState = NonNullable<ReturnType<typeof useIssueDetail>>;
