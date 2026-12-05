import type React from 'react';
import { useState } from 'react';
import { propagateLabels } from '../../services/labelPropagation';
import type { Space } from '../../types/space';
import type { IssueType } from '../../types/issue';
import { createIssue, getNextIssueKey, useIssuesBySpace } from '../../hooks/useIssues';
import { buildNewIssue, newTicketStatus } from '../../utils/newIssue';
import { currentSprintKey } from '../../utils/sprintUtils';
import { NO_ISSUES } from '../../utils/emptyLists';
import { useResetWhen } from '../../hooks/useResetWhen';
import { useCreateIssueFields } from './useCreateIssueFields';
import { effectiveSprint, missingForTicket, sprintChoices, sprintsOpenTo } from './createIssueForm';
import { must } from '../../utils/must';

interface Options {
  isOpen: boolean;
  onClose: () => void;
  space: Space | undefined;
  defaultStatus: string;
  spaces: Space[];
  chooseSpace: boolean;
  defaultSprint: string | undefined;
  /** The ticket type the dialog starts as (the palette's `create bug in CERT`); the usual default when absent. */
  defaultType?: IssueType;
}

/** State and submit of the Create Issue dialog: the chosen space, the fields, the sprints on offer and saving the ticket. */
export function useCreateIssueModal({ isOpen, onClose, space: spaceProp, defaultStatus, spaces, chooseSpace, defaultSprint, defaultType }: Options) {
  // When opened from a cross-space page (e.g. Sprints), the user picks which space gets the ticket
  const [pickedSpaceId, setPickedSpaceId] = useState<number | undefined>(undefined);
  // The space is always chosen explicitly; it is pre-selected when the caller already has a space in context.
  const space = spaces.length > 0 ? spaces.find(s => s.id === pickedSpaceId) : spaceProp;
  const fields = useCreateIssueFields(newTicketStatus(defaultStatus));
  const { title, description, attachments, type, status, parentId, priority, dueDate, labels, sprint, setStatus, setType, setSprint, setParentId, setError, clearFields } = fields;
  const openSprints = sprintsOpenTo(sprintChoices(defaultSprint), space?.id);
  const sprintValue = effectiveSprint(sprint, openSprints);
  const [loading, setLoading] = useState(false);

  const spaceIssues = useIssuesBySpace(space?.id) ?? NO_ISSUES;

  // Sync status when defaultStatus changes
  useResetWhen([isOpen, defaultStatus, defaultSprint, defaultType, chooseSpace, spaceProp?.id], () => {
    if (isOpen) {
      setStatus(newTicketStatus(defaultStatus));
      setSprint(defaultSprint || currentSprintKey());
      setPickedSpaceId(chooseSpace ? undefined : spaceProp?.id);
      if (defaultType) setType(defaultType);
      setParentId(undefined);
    }
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const missing = missingForTicket({ title, hasSpace: !!space?.id, type, parentId });
    if (missing) { setError(missing); return; }

    setLoading(true);
    setError('');

    try {
      const newIssue = buildNewIssue({
        spaceId: must(must(space).id), key: await getNextIssueKey(must(space).key), title, description, type, status, priority, dueDate, labels,
        sprint: sprintValue, parentId, attachments, spaceIssues,
      });
      await createIssue(newIssue);
      if (parentId) await propagateLabels(parentId);
      onClose();
      clearFields();
    } catch {
      setError('Failed to create issue. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    clearFields();
    onClose();
  };

  const pickSpace = (id: number | undefined) => { setPickedSpaceId(id); setParentId(undefined); setError(''); };

  return { ...fields, space, pickedSpaceId, pickSpace, openSprints, sprintValue, loading, spaceIssues, handleSubmit, handleClose };
}
