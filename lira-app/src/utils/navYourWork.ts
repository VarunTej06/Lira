import type { Issue } from '../types/issue';
import { isMine } from './currentUser';

export type YourWorkTab = 'worked' | 'assigned' | 'starred';

export const YOUR_WORK_TABS: { id: YourWorkTab; label: string }[] = [
  { id: 'worked', label: 'Worked on' },
  { id: 'assigned', label: 'Assigned to me' },
  { id: 'starred', label: 'Starred' },
];

const stamp = (issue: Issue) => new Date(issue.updatedAt || issue.createdAt).getTime();

/** Up to eight tickets for each tab of the "Your work" menu: last touched, assigned to the person using Lira, and starred. */
export function yourWorkLists(issues: Issue[]): Record<YourWorkTab, Issue[]> {
  return {
    worked: [...issues].sort((a, b) => stamp(b) - stamp(a)).slice(0, 8),
    assigned: issues.filter(i => isMine(i)).slice(0, 8),
    starred: issues.filter(i => (i as unknown as { isStarred?: boolean }).isStarred).slice(0, 8),
  };
}
