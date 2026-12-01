import type { SpaceFilters } from '../../../utils/spaceFilters';
import { useState } from 'react';
import { isHosted } from '../../../utils/edition';
import type { Space } from '../../../types/space';
import type { Issue } from '../../../types/issue';
import type { GroupBy } from '../boardColumns';
import { useBoardFilters } from './useBoardFilters';
import { PALETTE } from '../../../theme/palette';
import { readWipEnabled, writeWipEnabled } from '../../../utils/boardWipToggle';
import { useActionBarModals, useDropdown, useGroupBy, useShareExport } from './useActionBarParts';

// ─── Types ───────────────────────────────────────────────────────────────────

export type { GroupBy };

export interface BoardActionBarProps {
  space: Space | undefined;
  issues?: Issue[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  filterAssignee: boolean;
  onFilterAssigneeToggle: () => void;
  activeTab: string;
  onTabChange: (tab: string) => void;
  onFilterChange?: (filters: SpaceFilters) => void;
  onGroupChange?: (groupBy: GroupBy) => void;
  onClearFilters?: () => void;
  availableLabels?: string[];
  onBulkAction?: () => void;
  isSpaceHidden?: boolean;
  isSpaceArchived?: boolean;
  onToggleHideSpace?: () => void;
  onToggleArchiveSpace?: () => void;
  onEditSpace?: () => void;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const MAIN_TABS = ['Summary', 'Board', 'List', 'Calendar', 'Sprints', 'Capacity'];
/** The tabs of the bar. People is the local edition's: the hosted edition has its own Users and Teams pages. */
export const mainTabs = (hosted: boolean = isHosted()): string[] => (hosted ? MAIN_TABS : [...MAIN_TABS, 'People']);
export const MORE_TABS = ['Forms', 'Documents', 'Attachments', 'Reports'];

export const PRIORITIES: { label: string; value: string; color: string }[] = [
  { label: 'Highest', value: 'highest', color: '#FF0000' },
  { label: 'High',    value: 'high',    color: PALETTE.danger },
  { label: 'Medium',  value: 'medium',  color: PALETTE.orangeDeep },
  { label: 'Low',     value: 'low',     color: PALETTE.success },
  { label: 'Lowest',  value: 'lowest',  color: PALETTE.info },
];

// ─── Component ────────────────────────────────────────────────────────────────

/** All the state of the space header: menus, filters, sharing and the modals opened from the ... menu. */
export function useActionBarState(props: BoardActionBarProps) {
  const {
    space, issues = [], searchQuery, onSearchChange, filterAssignee, onFilterAssigneeToggle, activeTab, onTabChange,
    onFilterChange, onGroupChange, onClearFilters, availableLabels = [], onBulkAction,
    isSpaceHidden = false, isSpaceArchived = false, onToggleHideSpace, onToggleArchiveSpace, onEditSpace,
  } = props;
  const share = useShareExport(space, issues);
  const modals = useActionBarModals();
  const filters = useBoardFilters(onFilterChange, onClearFilters);
  const [showMore, setShowMore, moreRef] = useDropdown();
  const group = useGroupBy(onGroupChange);
  const [showOverflow, setShowOverflow, overflowRef] = useDropdown();
  const [wipEnabled, setWipEnabled] = useState<boolean>(readWipEnabled);

  const handleMoreOptionClick = (tab: string) => {
    setShowMore(false);
    const normalized = tab.toLowerCase();
    if (normalized === 'forms') modals.setShowFormsModal(true);
    else if (normalized === 'docs' || normalized === 'documents') modals.setShowDocumentsModal(true);
    else if (normalized === 'attachments') modals.setShowAttachmentsModal(true);
    else if (normalized === 'reports') modals.setShowReportsModal(true);
    else onTabChange(tab);
  };

  const handleWipToggle = () => {
    const next = !wipEnabled;
    setWipEnabled(next);
    writeWipEnabled(next);
  };

  const handleBoardSettings = () => {
    setShowOverflow(false);
    modals.setShowBoardSettingsModal(true);
  };

  const handleBulkActions = () => {
    setShowOverflow(false);
    if (onBulkAction) onBulkAction();
    else modals.setShowBulkActionsModal(true);
  };

  const handleExportViewJSON = () => {
    share.exportViewJSON();
    setShowOverflow(false);
  };

  return {
    space, issues, searchQuery, onSearchChange, filterAssignee, onFilterAssigneeToggle, activeTab, onTabChange,
    onFilterChange, onGroupChange, onClearFilters, availableLabels, isSpaceHidden, isSpaceArchived,
    onToggleHideSpace, onToggleArchiveSpace, onEditSpace,
    showShare: share.showShare, setShowShare: share.setShowShare, copied: share.copied, setCopied: share.setCopied,
    exportToast: share.exportToast, setExportToast: share.setExportToast,
    handleCopyLink: share.handleCopyLink, showToast: share.showToast,
    handleExportCSV: share.handleExportCSV, handleExportJSON: share.handleExportJSON,
    ...modals,
    showMore, setShowMore, moreRef,
    filterPriorities: filters.priorities,
    filterLabels: filters.labels,
    filterStatuses: filters.statuses,
    handleStatusToggle: (v: string) => filters.toggle('statuses', v),
    handlePriorityToggle: (v: string) => filters.toggle('priorities', v),
    handleLabelToggle: (v: string) => filters.toggle('labels', v),
    handleClearFilters: filters.clearAll,
    handleClearGroup: filters.clearGroup,
    ...group,
    showOverflow, setShowOverflow, overflowRef,
    wipEnabled, setWipEnabled,
    handleMoreOptionClick,
    activeFilterCount: filters.activeCount,
    handleWipToggle, handleBoardSettings, handleBulkActions, handleExportViewJSON,
  };
}

export type ActionBarState = ReturnType<typeof useActionBarState>;
