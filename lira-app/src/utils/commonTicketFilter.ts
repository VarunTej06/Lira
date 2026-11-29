import type { Issue, IssueType } from '../types/issue';

/** The tickets a picker lists: those matching the type and the typed key or title, the home space first, then by key, at most 100. */
export function filterCandidates(candidates: Issue[], query: string, type: IssueType | 'all', homeSpaceId: number | undefined): Issue[] {
  const q = query.trim().toLowerCase();
  return candidates
    .filter(i => type === 'all' || i.type === type)
    .filter(i => !q || i.key.toLowerCase().includes(q) || i.title.toLowerCase().includes(q))
    .sort((a, b) => (a.spaceId === homeSpaceId ? 0 : 1) - (b.spaceId === homeSpaceId ? 0 : 1) || a.key.localeCompare(b.key, undefined, { numeric: true }))
    .slice(0, 100);
}
