import { facetOptions, issuesToCsv, presetCounts, searchIssues } from '../../../utils/issueSearch';
import { useState, useMemo, useEffect, useRef } from 'react';
import type { Issue } from '../../../types/issue';
import type { Space } from '../../../types/space';
import { useClickOutside } from '../../../hooks/useClickOutside';
import { useResetWhen } from '../../../hooks/useResetWhen';
import { downloadFile } from '../../../utils/download';
import { useFilterSelection } from './useFilterSelection';

export interface FiltersPageProps {
  issues: Issue[];
  spaces: Space[];
  onSelectIssue: (issue: Issue) => void;
  onSelectSpace?: (spaceId: number) => void;
  onBackToBoard?: () => void;
  initialPreset?: string | null;
  onClearPreset?: () => void;
}

/** All the state of the Filters page: the chosen filters, the matching tickets, sorting and exporting. */
export function useFiltersState(props: FiltersPageProps) {
  const { issues, spaces, onSelectIssue, onSelectSpace, onBackToBoard, initialPreset, onClearPreset } = props;
  const selection = useFilterSelection();
  const { currentSpec, applyPreset } = selection;
  const [exportToast, setExportToast] = useState<string | null>(null);

  // Dropdown open states for Row 2 facet filters
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  useClickOutside(dropdownRef, () => setOpenDropdown(null));

  // Automatically apply preset when initialPreset prop changes
  useResetWhen([initialPreset], () => { if (initialPreset) applyPreset(initialPreset); });
  useEffect(() => { if (initialPreset) onClearPreset?.(); }, [initialPreset, onClearPreset]);

  // Space map for quick lookup
  const spaceMap = useMemo(() => {
    const map: Record<number, Space> = {};
    spaces.forEach(s => { if (s.id) map[s.id] = s; });
    return map;
  }, [spaces]);

  const { labels: allLabels, assignees: allAssignees, teams: allTeams } = useMemo(() => facetOptions(issues), [issues]);
  const counts = useMemo(() => presetCounts(issues), [issues]);
  const filteredIssues = useMemo(() => searchIssues(issues, currentSpec), [issues, currentSpec]);

  const exportAs = (text: string, extension: string, mime: string, toast: string) => {
    downloadFile(text, `lira-filtered-issues-${new Date().toISOString().slice(0, 10)}.${extension}`, mime);
    setExportToast(toast);
    setTimeout(() => setExportToast(null), 2500);
  };
  const handleExportCSV = () => exportAs(issuesToCsv(filteredIssues, id => spaceMap[id]?.name || String(id)), 'csv', 'text/csv;charset=utf-8;', 'Exported CSV');
  const handleExportJSON = () => exportAs(JSON.stringify(filteredIssues, null, 2), 'json', 'application/json', 'Exported JSON');

  return {
    issues, spaces, onSelectIssue, onSelectSpace, onBackToBoard, initialPreset, onClearPreset,
    ...selection,
    exportToast, setExportToast, openDropdown, setOpenDropdown, dropdownRef,
    spaceMap, allLabels, allAssignees, allTeams, presetCounts: counts, filteredIssues,
    handleExportCSV, handleExportJSON,
  };
}

export type FiltersState = ReturnType<typeof useFiltersState>;
