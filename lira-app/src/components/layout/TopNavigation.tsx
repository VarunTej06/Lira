import { BrandMark } from './BrandMark';
import type React from 'react';
import { useState } from 'react';
import { Settings } from 'lucide-react';
import { AccountDropdown } from './AccountDropdown';
import { SettingsModal, type SettingsSection } from './SettingsModal';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import { WorkControls } from './topnav/WorkControls';
import { NotificationsBell } from './topnav/NotificationsBell';
import { ThemeToggle } from '../public/ThemeToggle';

/** The hosted edition has one palette per mode, chosen with the button on the bar, so its Settings dialog opens past Appearance. */
const FIRST_SECTION: SettingsSection = isHosted() ? 'general' : 'appearance';
import { SystemSettingsModal } from './topnav/SystemSettingsModal';
import { useBackupActions } from './topnav/useBackupActions';
import { PcSaveIndicator } from './topnav/PcSaveIndicator';
import { NavToastBanner } from './topnav/NavToastBanner';
import { isHosted } from '../../utils/edition';

// ─── Props ────────────────────────────────────────────────────────────────────

interface TopNavigationProps {
  onCreateIssue?: () => void;
  issues?: Issue[];
  spaces?: Space[];
  onSelectIssue?: (issue: Issue) => void;
  onApplyFilter?: (filter: string) => void;
  onNavigateToFilters?: () => void;
}

// ─── Main TopNavigation Export ────────────────────────────────────────────────

export const TopNavigation: React.FC<TopNavigationProps> = ({
  onCreateIssue,
  issues = [],
  spaces = [],
  onSelectIssue,
  onApplyFilter,
  onNavigateToFilters,
}) => {
  const [showUnifiedSettingsModal, setShowUnifiedSettingsModal] = useState(false);
  const [settingsInitialSection, setSettingsInitialSection] = useState<SettingsSection>(FIRST_SECTION);

  const { toast, showToast, importing, importStatus, setImportStatus, syncState, fileRef, handleImport, handleExport } = useBackupActions();
  const [showSystemModal, setShowSystemModal] = useState(false);

  return (
    <nav className="mx-2 mt-2 h-14 flex items-center gap-3 flex-shrink-0 z-40 relative">
      {/* Left: the product mark, on the page frame */}
      <BrandMark />

      {/* Centre: the working controls, in one dark box */}
      <WorkControls issues={issues} spaces={spaces} onCreateIssue={onCreateIssue} onSelectIssue={onSelectIssue} onApplyFilter={onApplyFilter} onNavigateToFilters={onNavigateToFilters} />

      {/* Right: save state and utilities, on the page frame */}
      <div className="flex-1 basis-0 flex items-center justify-end gap-2">

      {/* Local PC Storage Indicator: it saves to this computer's disk through the local server, so the hosted edition has none */}
      {!isHosted() && <PcSaveIndicator status={syncState.status} filePath={syncState.filePath} showToast={showToast} />}

        {isHosted() && <ThemeToggle onBar />}
        <NotificationsBell issues={issues} onSelectIssue={onSelectIssue} />

        {/* Wired Settings Gear Icon Button */}
        <button aria-label="Settings and administration" type="button"
          onClick={() => {
            setSettingsInitialSection(FIRST_SECTION);
            setShowUnifiedSettingsModal(true);
          }}
          className={`w-10 h-10 rounded-full flex items-center justify-center bg-lira-nav border border-white/10 hover:border-white/30 transition-colors cursor-pointer ${
            showUnifiedSettingsModal ? 'text-white ring-1 ring-white/40' : 'text-white/75 hover:text-white'
          }`}
          title="Settings & Administration"
        >
          <Settings className="w-4.5 h-4.5" style={{ width: 18, height: 18 }} />
        </button>

        <AccountDropdown />
      </div>

      {/* Hidden file input for import */}
      <input ref={fileRef} type="file" accept=".json" onChange={handleImport} className="hidden" />

      {/* Unified Settings Modal (Appearance, Export/Backup, Profile) */}
      <SettingsModal
        isOpen={showUnifiedSettingsModal}
        onClose={() => setShowUnifiedSettingsModal(false)}
        initialSection={settingsInitialSection}
        onToast={showToast}
      />

      {/* Toast Feedback Banner */}
      {toast && <NavToastBanner toast={toast} />}

      {/* System Settings & Data Backup Modal */}
      <SystemSettingsModal
        isOpen={showSystemModal}
        onClose={() => { setShowSystemModal(false); setImportStatus(null); }}
        importing={importing}
        importStatus={importStatus}
        onExport={handleExport}
        onImportClick={() => fileRef.current?.click()}
      />
    </nav>
  );
};
