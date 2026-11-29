import { useCallback } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { Issue, IssueType, LinkedIssue } from '../../../types/issue';
import type { LinkType } from '../../../utils/ticketLinks';
import { deleteIssue } from '../../../hooks/useIssues';
import { confirmDialog } from '../../common/dialogStore';
import { adoptChildren, createChildOf } from './ticketWrites';
import { parentFields, typeChangeFields, withBlockers, withLinks, withoutLinkTo } from './ticketDraft';

interface EditContext {
  local: Issue | null;
  setLocal: Dispatch<SetStateAction<Issue | null>>;
  spaceIssues: Issue[];
  childIssues: Issue[];
  setDetachChildren: (detach: boolean) => void;
}

/** The edits that change the ticket's draft only: type, parent, blockers and links. Nothing is saved until "Save changes". */
export function useTicketEdits({ local, setLocal, spaceIssues, childIssues, setDetachChildren }: EditContext) {
  const patch = useCallback(async (changes: Partial<Issue>) => {
    setLocal(prev => (prev ? { ...prev, ...changes } : prev));
  }, [setLocal]);

  /** Turns the Blocked switch on (with the ticket it waits on) or off. It edits the draft; Save changes writes it. */
  const handleBlockedChange = useCallback((ids: number[]) => {
    setLocal(prev => (prev ? withBlockers(prev, ids) : prev));
  }, [setLocal]);

  const handleTypeChange = useCallback(async (newType: IssueType) => {
    if (!local?.id || local.type === newType) return;
    const changes = typeChangeFields(local, newType);

    // Hierarchy Impact 2: Converting to Subtask -> cannot have child issues
    if (newType === 'subtask' && childIssues.length > 0) {
      const confirmDetach = await confirmDialog({
        title: 'Convert to subtask',
        message: `Converting ${local.key} to a subtask will detach its ${childIssues.length} child issue${childIssues.length === 1 ? '' : 's'} when you save, because subtasks cannot have child issues.`,
        confirmLabel: 'Convert',
      });
      if (!confirmDetach) return;
      setDetachChildren(true);
    } else if (newType !== 'subtask') {
      setDetachChildren(false);
    }

    await patch(changes);
  }, [local, childIssues, patch, setDetachChildren]);

  const handleParentChange = useCallback(async (newParentId: number | undefined) => {
    if (!local?.id) return;
    const parent = newParentId ? spaceIssues.find(i => i.id === newParentId) : undefined;
    if (newParentId && !parent) return;
    await patch(parentFields(parent));
  }, [local, spaceIssues, patch]);

  /** Links are part of the draft: Save changes writes them and the other end of each. */
  const handleAddLinks = useCallback((picks: { issueId: number; linkType: LinkType }[]) => {
    setLocal(prev => (prev ? withLinks(prev, picks) : prev));
  }, [setLocal]);

  const handleRemoveLink = useCallback((link: LinkedIssue) => {
    setLocal(prev => (prev ? withoutLinkTo(prev, link) : prev));
  }, [setLocal]);

  return { patch, handleBlockedChange, handleTypeChange, handleParentChange, handleAddLinks, handleRemoveLink };
}

/** The actions that write at once, without waiting for "Save changes": new children, adopted children and deleting the ticket. */
export function useTicketWrites(local: Issue | null, onClose: () => void, setShowDeleteConfirm: (show: boolean) => void) {
  const handleCreateChildIssue = useCallback(async (title: string, type: IssueType) => {
    if (local) await createChildOf(local, title, type);
  }, [local]);

  /** Puts existing tickets under this one. Like creating a child, this is saved at once. */
  const handleAdoptChildren = useCallback(async (children: Issue[]) => {
    if (local) await adoptChildren(local, children);
  }, [local]);

  const handleConfirmDelete = useCallback(async () => {
    if (!local?.id) return;
    await deleteIssue(local.id);
    setShowDeleteConfirm(false);
    onClose();
  }, [local, onClose, setShowDeleteConfirm]);

  return { handleCreateChildIssue, handleAdoptChildren, handleConfirmDelete };
}
