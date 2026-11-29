import type { Issue } from '../types/issue';
import type { Space } from '../types/space';

/** At most 10 tickets whose key, title or a label matches the typed text. */
export function searchIssues(issues: Issue[], query: string, match: (query: string, text: string) => boolean): Issue[] {
  if (!query.trim()) return [];
  return issues
    .filter(issue => match(query, issue.key) || match(query, issue.title) || issue.labels?.some(l => match(query, l)))
    .slice(0, 10);
}

/** Search results grouped under the name of their space ("Other" when the space is unknown). */
export function groupBySpaceName(results: Issue[], spaceMap: Record<number, Space>): Record<string, Issue[]> {
  const map: Record<string, Issue[]> = {};
  for (const issue of results) {
    const name = spaceMap[issue.spaceId]?.name ?? 'Other';
    const group = map[name] ?? [];
    group.push(issue);
    map[name] = group;
  }
  return map;
}

/** Spaces by id, for naming the space of a result. */
export function spacesById(spaces: Space[]): Record<number, Space> {
  const map: Record<number, Space> = {};
  for (const s of spaces) if (s.id) map[s.id] = s;
  return map;
}

/** The result a step up or down lands on, wrapping around at both ends. */
export const stepIndex = (index: number, length: number, step: 1 | -1): number => (index + step + length) % length;
