import type { Issue } from '../types/issue';
import { isHosted } from './edition';
import { signedInUserId } from './hostedOrg';
import { loadProfile } from './userPrefs';

/** How tickets made before the profile existed spell the owner's name. They still count as "mine". */
const EARLIER_SPELLINGS = ['Varun Tej'];

/** The person using Lira, from Settings → Profile. */
export function currentUser() {
  const { name, initials } = loadProfile();
  return { name, initials, aliases: [name, initials, ...EARLIER_SPELLINGS] };
}

/**
 * True when the ticket is assigned to the person using Lira. Local: by initials, name, or an earlier spelling. Hosted: by account id,
 * because two people can share initials; a ticket with no id (older data) counts only when the full name is the same.
 */
export function isMine(issue: Pick<Issue, 'assignee' | 'assigneeInitials' | 'assigneeId'>): boolean {
  if (isHosted()) return issue.assigneeId ? issue.assigneeId === signedInUserId() : !!issue.assignee && issue.assignee === currentUser().name;
  const { aliases } = currentUser();
  return aliases.includes(issue.assigneeInitials ?? '\u0000') || aliases.includes(issue.assignee ?? '\u0000');
}
