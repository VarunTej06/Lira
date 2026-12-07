import { useCallback, type Dispatch, type SetStateAction } from 'react';
import type { Attachment, Comment, Issue } from '../../../types/issue';
import { addComment, editComment } from '../../../services/hostedComments';

/** Comments are saved at once, like posting one; they are not part of the draft. Each returns false when the save was refused, so the text stays. */
export function useCommentActions(local: Issue | null, setLocal: Dispatch<SetStateAction<Issue | null>>) {
  const show = useCallback((comments: Comment[] | null) => {
    if (!comments) return false;
    setLocal(prev => (prev ? { ...prev, comments } : prev));
    return true;
  }, [setLocal]);

  const handleAddComment = useCallback(async (comment: Comment) => {
    if (!local?.id) return false;
    return show(await addComment({ ...local, id: local.id }, comment));
  }, [local, show]);

  /** Only the author's own comment can be changed. */
  const handleEditComment = useCallback(async (id: string, content: string, attachments: Attachment[]) => {
    if (!local?.id) return false;
    return show(await editComment({ ...local, id: local.id }, id, content, attachments));
  }, [local, show]);
  return { handleAddComment, handleEditComment };
}
