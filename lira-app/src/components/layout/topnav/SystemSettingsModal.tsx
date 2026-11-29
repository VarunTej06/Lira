import type React from 'react';
import { HardDrive } from 'lucide-react';
import { Modal } from '../../common/Modal';
import { BackupActions, ThemeSettings } from './SystemSettingsParts';

export const SystemSettingsModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  importing: boolean;
  importStatus: string | null;
  onExport: () => void;
  onImportClick: () => void;
}> = ({ isOpen, onClose, importing, importStatus, onExport, onImportClick }) => (
  <Modal isOpen={isOpen} onClose={onClose} title="System & Data Management" size="md">
    <div className="p-6 space-y-6 text-lira-text">
      {/* PC Disk info */}
      <div>
        <h3 className="text-sm font-bold text-lira-text flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-emerald-600" />
          Local PC Disk Persistence
        </h3>
        <p className="text-xs text-lira-muted mt-1 leading-relaxed">
          All data is partitioned into individual space files (<code className="bg-gray-100 px-1 py-0.5 rounded font-mono">data/spaces/*.json</code>) and simultaneously consolidated at <code className="bg-gray-100 px-1 py-0.5 rounded font-mono">data/lira-workspace.json</code>.
        </p>
      </div>

      <BackupActions importing={importing} importStatus={importStatus} onExport={onExport} onImportClick={onImportClick} />
      <ThemeSettings isOpen={isOpen} />
    </div>
  </Modal>
);
