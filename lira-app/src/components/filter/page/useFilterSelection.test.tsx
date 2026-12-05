import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup } from '../../../test/render';
import { hookResult } from '../../board/hookProbe';
import { useFilterSelection } from './useFilterSelection';
import { appStorage } from '../../../utils/appStorage';
import { SAVED_FILTERS_KEY, savedFilterPreset } from '../../../utils/savedFilters';

afterEach(() => { cleanup(); appStorage.remove(SAVED_FILTERS_KEY); });

const hook = () => hookResult(useFilterSelection);

describe('useFilterSelection', () => {
  it('starts with nothing chosen, newest update first', () => {
    const r = hook().current;
    expect(r.currentSpec).toEqual({
      query: '', spaces: [], statuses: [], priorities: [], types: [], assignees: [], labels: [], team: 'all', recentOnly: false, sort: 'updatedAt', ascending: false,
    });
    expect(r.activeFiltersCount).toBe(0);
    expect(r.activePreset).toBe('all');
  });

  it('applies a preset, marks it active, and clears everything with "all"', () => {
    const r = hook();
    act(() => r.current.setSearchQuery('login'));
    act(() => r.current.applyPreset('open'));
    expect(r.current.selectedStatuses).toEqual(['backlog', 'todo', 'inprogress']);
    expect(r.current.searchQuery).toBe('login');
    expect(r.current.activePreset).toBe('open');
    expect(r.current.activeFiltersCount).toBe(2);
    act(() => r.current.applyPreset('all'));
    expect(r.current.currentSpec.query).toBe('');
    expect(r.current.selectedStatuses).toEqual([]);
  });

  it('applies a pinned saved filter given as a "saved:<id>" preset', () => {
    const spec = { ...hook().current.currentSpec, labels: ['api'], sort: 'title' as const };
    appStorage.set(SAVED_FILTERS_KEY, JSON.stringify([{ id: 'f1', name: 'API', spec, createdAt: 'now', pinned: true }]));
    const r = hook();
    act(() => r.current.applyPreset(savedFilterPreset('f1')));
    expect(r.current.currentSpec).toEqual(spec);
    expect(r.current.activePreset).toBe('all');
  });

  it('leaves the filters alone for a saved filter that is gone', () => {
    const r = hook();
    act(() => r.current.setSearchQuery('login'));
    act(() => r.current.applyPreset(savedFilterPreset('gone')));
    expect(r.current.searchQuery).toBe('login');
    expect(r.current.activePreset).toBe('all');
  });

  it('puts a saved filter back and resets the preset to "all"', () => {
    const r = hook();
    act(() => r.current.applyPreset('completed'));
    act(() => r.current.applySpec({ ...r.current.currentSpec, query: 'x', labels: ['api'], sort: 'title', ascending: true, recentOnly: true, statuses: [] }));
    expect(r.current.activePreset).toBe('all');
    expect(r.current.currentSpec).toMatchObject({ query: 'x', labels: ['api'], sort: 'title', ascending: true, recentOnly: true });
  });

  it('edge case: an unknown preset changes no choice', () => {
    const r = hook();
    act(() => r.current.setSelectedTeam('core'));
    act(() => r.current.applyPreset('no-such-preset'));
    expect(r.current.selectedTeam).toBe('core');
    expect(r.current.activeFiltersCount).toBe(1);
  });

  it('clears all but keeps the sort', () => {
    const r = hook();
    act(() => { r.current.setSelectedTeam('core'); r.current.setSortField('key'); });
    act(() => r.current.clearAllFilters());
    expect(r.current.selectedTeam).toBe('all');
    expect(r.current.sortField).toBe('key');
  });

  it('toggles the direction on the same column and starts descending on a new one', () => {
    const r = hook();
    act(() => r.current.toggleSort('updatedAt'));
    expect(r.current.sortAsc).toBe(true);
    act(() => r.current.toggleSort('title'));
    expect(r.current.sortField).toBe('title');
    expect(r.current.sortAsc).toBe(false);
  });
});
