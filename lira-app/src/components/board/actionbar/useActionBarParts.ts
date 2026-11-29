import { useRef, useState } from 'react';
import type { Space } from '../../../types/space';
import type { Issue } from '../../../types/issue';
import { useClickOutside } from '../../../hooks/useClickOutside';
import { downloadFile } from '../../../utils/download';
import type { GroupBy } from '../boardColumns';
import { issuesToCSV } from '../../../utils/boardCsv';

export const GROUP_OPTIONS: { label: string; value: GroupBy }[] = [
  { label: 'Status',       value: 'status'   },
  { label: 'Assignee',     value: 'assignee' },
  { label: 'Priority',     value: 'priority' },
  { label: 'Epic / Parent',value: 'epic'     },
];

/** A menu that opens and closes, and closes when you click outside its box. */
export function useDropdown() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false));
  return [open, setOpen, ref] as const;
}

/** Which of the modals opened from the header menus is showing. */
export function useActionBarModals() {
  const [showBoardSettingsModal, setShowBoardSettingsModal] = useState(false);
  const [showWipLimitsModal, setShowWipLimitsModal] = useState(false);
  const [showBulkActionsModal, setShowBulkActionsModal] = useState(false);
  const [showFormsModal, setShowFormsModal] = useState(false);
  const [showDocumentsModal, setShowDocumentsModal] = useState(false);
  const [showAttachmentsModal, setShowAttachmentsModal] = useState(false);
  const [showReportsModal, setShowReportsModal] = useState(false);
  return {
    showBoardSettingsModal, setShowBoardSettingsModal,
    showWipLimitsModal, setShowWipLimitsModal,
    showBulkActionsModal, setShowBulkActionsModal,
    showFormsModal, setShowFormsModal,
    showDocumentsModal, setShowDocumentsModal,
    showAttachmentsModal, setShowAttachmentsModal,
    showReportsModal, setShowReportsModal,
  };
}

/** The share dialog: copying the link and exporting the board, with the short confirmation each one shows. */
export function useShareExport(space: Space | undefined, issues: Issue[]) {
  const [showShare, setShowShare] = useState(false);
  const [copied, setCopied] = useState(false);
  const [exportToast, setExportToast] = useState<string | null>(null);

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const showToast = (msg: string) => {
    setExportToast(msg);
    setTimeout(() => setExportToast(null), 2000);
  };

  const exportAs = (text: string, suffix: string, mime: string, toast?: string) => {
    downloadFile(text, `${space?.name ?? 'board'}-${suffix}`, mime);
    if (toast) showToast(toast);
  };

  return {
    showShare, setShowShare, copied, setCopied, exportToast, setExportToast, handleCopyLink, showToast,
    handleExportCSV: () => exportAs(issuesToCSV(issues), 'export.csv', 'text/csv', 'CSV exported!'),
    handleExportJSON: () => exportAs(JSON.stringify(issues, null, 2), 'export.json', 'application/json', 'JSON exported!'),
    exportViewJSON: () => exportAs(JSON.stringify(issues, null, 2), 'view.json', 'application/json'),
  };
}

/** The "Group by" menu: the chosen grouping, its label, and picking one closes the menu and tells the board. */
export function useGroupBy(onGroupChange?: (groupBy: GroupBy) => void) {
  const [groupBy, setGroupBy] = useState<GroupBy>('status');
  const [showGroup, setShowGroup, groupRef] = useDropdown();
  const handleGroupChange = (value: GroupBy) => {
    setGroupBy(value);
    setShowGroup(false);
    onGroupChange?.(value);
  };
  const currentGroupLabel = GROUP_OPTIONS.find(o => o.value === groupBy)?.label ?? 'Status';
  return { groupBy, setGroupBy, showGroup, setShowGroup, groupRef, handleGroupChange, currentGroupLabel };
}
