import type { FilterSpec } from './savedFilters';

/** Nothing chosen (fresh lists each time, so no two specs share one): the sort is kept by the caller. */
const cleared = () => ({ query: '', spaces: [], statuses: [], priorities: [], types: [], assignees: [], labels: [], team: 'all', recentOnly: false });

/** What the Filters page shows after a preset is clicked ("all", "open", "completed", "recent"); any other name changes nothing. */
export function presetSpec(preset: string, current: FilterSpec): FilterSpec {
  const { query } = current;
  switch (preset) {
    case 'all': return { ...current, ...cleared() };
    case 'open': return { ...current, ...cleared(), query, statuses: ['backlog', 'todo', 'inprogress'] };
    case 'completed': return { ...current, ...cleared(), query, statuses: ['done'] };
    case 'recent': return { ...current, statuses: [], recentOnly: true, sort: 'updatedAt', ascending: false };
    default: return current;
  }
}

/** How many kinds of filter are on (a facet with any choice counts once), for the badge on the page. */
export function countActiveFilters(s: FilterSpec): number {
  const on = [s.spaces, s.statuses, s.priorities, s.types, s.assignees, s.labels].filter(list => list.length > 0).length;
  return on + (s.team !== 'all' ? 1 : 0) + (s.recentOnly ? 1 : 0) + (s.query.trim() ? 1 : 0);
}
