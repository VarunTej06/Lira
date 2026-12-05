import { useCallback, useState } from 'react';
import type { IssueType } from '../types/issue';

export interface CreateIssueOptions { sprint?: string; spaceId?: number; chooseSpace?: boolean; type?: IssueType }

/** Whether the Create dialog is open and what it starts with: the status, the sprint to preselect, the space, whether the person must pick one, and the ticket type. */
export function useCreateIssueDialog() {
  const [isOpen, setOpen] = useState(false);
  const [status, setStatus] = useState('todo');
  const [sprint, setSprint] = useState<string | undefined>(undefined);
  const [spaceId, setSpaceId] = useState<number | undefined>(undefined);
  const [chooseSpace, setChooseSpace] = useState(false);
  const [type, setType] = useState<IssueType | undefined>(undefined);
  const open = useCallback((newStatus: string, opts?: CreateIssueOptions) => {
    setStatus(newStatus);
    setSprint(opts?.sprint);
    setSpaceId(opts?.spaceId);
    setChooseSpace(!!opts?.chooseSpace);
    setType(opts?.type);
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);
  return { isOpen, status, sprint, spaceId, chooseSpace, type, open, close };
}
