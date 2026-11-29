import { describe, expect, it } from 'vitest';
import { countActiveFilters, presetSpec } from './filterPresets';
import type { FilterSpec } from './savedFilters';

const busy: FilterSpec = {
  query: 'login', spaces: [1], statuses: ['todo'], priorities: ['high'], types: ['bug'], assignees: ['VY'], labels: ['api'],
  team: 'core', recentOnly: true, sort: 'title', ascending: true,
};

describe('presetSpec', () => {
  it('"all" clears every choice, the search too, and keeps the sort', () => {
    expect(presetSpec('all', busy)).toEqual({ query: '', spaces: [], statuses: [], priorities: [], types: [], assignees: [], labels: [], team: 'all', recentOnly: false, sort: 'title', ascending: true });
  });
  it('"open" and "completed" set the statuses, clear the other facets and keep the search', () => {
    expect(presetSpec('open', busy)).toMatchObject({ query: 'login', statuses: ['backlog', 'todo', 'inprogress'], spaces: [], team: 'all', recentOnly: false, sort: 'title' });
    expect(presetSpec('completed', busy)).toMatchObject({ query: 'login', statuses: ['done'], labels: [], recentOnly: false });
  });
  it('"recent" turns on recent-only, clears statuses and sorts by newest update, leaving the rest', () => {
    expect(presetSpec('recent', busy)).toEqual({ ...busy, statuses: [], recentOnly: true, sort: 'updatedAt', ascending: false });
  });
  it('ignores a name it does not know', () => {
    expect(presetSpec('mine', busy)).toBe(busy);
  });
});

describe('countActiveFilters', () => {
  it('counts each kind of filter once, and the search only when it has words', () => {
    expect(countActiveFilters(busy)).toBe(9);
    expect(countActiveFilters({ ...presetSpec('all', busy), query: '   ' })).toBe(0);
    expect(countActiveFilters({ ...presetSpec('all', busy), statuses: ['a', 'b'] })).toBe(1);
  });
});
