import { useCallback, type MutableRefObject } from 'react';
import type { Comment, Issue } from '../../../types/issue';
import { newComment, NO_COMMENT_DRAFT, type CommentDraft } from '../commentUtils';
import { notifySaved } from '../../common/savedToastStore';
import { alertDialog, chooseDialog } from '../../common/dialogStore';
import { commitTicket } from './ticketWrites';

interface SaveContext {
  local: Issue | null;
  issue: Issue | null;
  titleVal: string;
  descVal: string;
  detachChildren: boolean;
  childIssues: Issue[];
  onClose: () => void;
  /** Whether anything changed, read at the moment of saving. */
  dirtyRef: MutableRefObject<boolean>;
  commentDraft: CommentDraft;
  unsentComment: boolean;
  setCommentDraft: (draft: CommentDraft) => void;
  addComment: (comment: Comment) => Promise<boolean>;
}

/** "Save changes": asks about an unsent comment, checks the title, writes the ticket and closes it. */
export function useSaveTicket(c: SaveContext) {
  const { local, issue, titleVal, descVal, detachChildren, childIssues, onClose, dirtyRef, unsentComment, commentDraft, setCommentDraft, addComment } = c;
  return useCallback(async () => {
    if (!local?.id) return;
    // nothing was changed: just close, and do not claim that something was saved
    if (!dirtyRef.current) { onClose(); return; }
    if (!titleVal.trim()) {
      await alertDialog({ title: 'Title needed', message: 'The title cannot be empty.' });
      return;
    }
    if (unsentComment) {
      // The comment has its own Save button; do not lose it because the ticket's button was pressed instead
      const answer = await chooseDialog({ title: 'Save your comment?', message: 'You wrote a comment and have not saved it. Save it with the ticket, or discard it?', confirmLabel: 'Save comment', altLabel: 'Discard comment', cancelLabel: 'Keep editing' });
      if (answer === null) return;
      if (answer === 'confirm') await addComment(newComment(commentDraft));
      setCommentDraft(NO_COMMENT_DRAFT);
    }
    await commitTicket({ local, original: issue, title: titleVal, description: descVal, detachChildren, children: childIssues });
    notifySaved('Changes saved');
    onClose(); // saving closes the ticket
  }, [local, issue, titleVal, descVal, detachChildren, childIssues, onClose, dirtyRef, unsentComment, commentDraft, setCommentDraft, addComment]);
}
