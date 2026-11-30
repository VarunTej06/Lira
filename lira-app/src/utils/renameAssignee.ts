import { db } from '../db/db';
import { updateIssue } from '../hooks/useIssues';
import type { Issue } from '../types/issue';
import { initialsOf } from './hostedProfile';
import { must } from './must';

/** The tickets (epics included) held by `oldName`, each with the new name and the initials of it; tickets of anyone else are left out. */
export function renameAssignee(issues: readonly Issue[], oldName: string, newName: string): Issue[] {
  if (oldName === newName) return [];
  return issues.filter(i => i.assignee === oldName).map(i => ({ ...i, assignee: newName, assigneeInitials: initialsOf(newName) }));
}

/** Saves the new name on every ticket that still carries the old one, through the usual ticket-save path; the saves are independent, so they run together. */
export async function carryRename(oldName: string, newName: string): Promise<void> {
  if (oldName === newName) return;
  const held = renameAssignee(await db.issues.where('assignee').equals(oldName).toArray(), oldName, newName);
  await Promise.all(held.filter(t => t.id).map(t => updateIssue(must(t.id), { assignee: t.assignee, assigneeInitials: t.assigneeInitials })));
}
