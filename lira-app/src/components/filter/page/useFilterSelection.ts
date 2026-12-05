import { useMemo, useState } from 'react';
import { countActiveFilters, presetSpec } from '../../../utils/filterPresets';
import { isSavedPreset, SAVED_FILTERS_KEY, savedSpecFor, type FilterSpec, type SavedFilter } from '../../../utils/savedFilters';
import { readList } from '../../../hooks/useStoredList';

type SortField = FilterSpec['sort'];

/** The choices made on the Filters page (search, facets, preset, sort) and the ways to change them together. */
export function useFilterSelection() {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSpaces, setSelectedSpaces] = useState<number[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [selectedPriorities, setSelectedPriorities] = useState<string[]>([]);
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>([]);
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [selectedTeam, setSelectedTeam] = useState<string>('all');
  const [activePreset, setActivePreset] = useState<string>('all');
  const [isRecentOnly, setIsRecentOnly] = useState<boolean>(false);
  const [sortField, setSortField] = useState<SortField>('updatedAt');
  const [sortAsc, setSortAsc] = useState(false);

  /** Everything chosen on the page, as one value, so it can be saved and put back. */
  const currentSpec = useMemo<FilterSpec>(() => ({
    query: searchQuery, spaces: selectedSpaces, statuses: selectedStatuses, priorities: selectedPriorities, types: selectedTypes, assignees: selectedAssignees,
    labels: selectedLabels, team: selectedTeam, recentOnly: isRecentOnly, sort: sortField, ascending: sortAsc,
  }), [searchQuery, selectedSpaces, selectedStatuses, selectedPriorities, selectedTypes, selectedAssignees, selectedLabels, selectedTeam, isRecentOnly, sortField, sortAsc]);

  const setAll = (spec: FilterSpec) => {
    setSearchQuery(spec.query); setSelectedSpaces(spec.spaces); setSelectedStatuses(spec.statuses); setSelectedPriorities(spec.priorities); setSelectedTypes(spec.types);
    setSelectedAssignees(spec.assignees); setSelectedLabels(spec.labels); setSelectedTeam(spec.team); setIsRecentOnly(spec.recentOnly); setSortField(spec.sort); setSortAsc(spec.ascending);
  };
  const applySpec = (spec: FilterSpec) => { setAll(spec); setActivePreset('all'); };
  const clearAllFilters = () => { setAll(presetSpec('all', currentSpec)); setActivePreset('all'); };
  const applyPreset = (preset: string) => {
    if (!isSavedPreset(preset)) { setActivePreset(preset); setAll(presetSpec(preset, currentSpec)); return; }
    const saved = savedSpecFor(preset, readList<SavedFilter>(SAVED_FILTERS_KEY)); // a pinned filter opened from the sidebar
    if (saved) applySpec(saved);
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortAsc(!sortAsc);
    else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  return {
    searchQuery, setSearchQuery, selectedSpaces, setSelectedSpaces, selectedStatuses, setSelectedStatuses,
    selectedPriorities, setSelectedPriorities, selectedTypes, setSelectedTypes, selectedAssignees, setSelectedAssignees,
    selectedLabels, setSelectedLabels, selectedTeam, setSelectedTeam, activePreset, setActivePreset,
    isRecentOnly, setIsRecentOnly, sortField, setSortField, sortAsc, setSortAsc,
    clearAllFilters, applyPreset, currentSpec, applySpec, toggleSort,
    activeFiltersCount: countActiveFilters(currentSpec),
  };
}
