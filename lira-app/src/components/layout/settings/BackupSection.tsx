import { Download, Upload, RefreshCw, Save } from 'lucide-react';
import type { SettingsState } from './useSettingsState';
import { BackupAction, DiskStatusCard } from './BackupParts';

const NEUTRAL = 'bg-gray-50 hover:bg-gray-100 text-lira-text border-lira-border';

/** Disk sync, export and import. */
export function BackupSection(s: SettingsState) {
  const { activeSection, syncState, backupLoading, restoreLoading, importStatus, fileInputRef, handleBackupToDisk, handleExportBackupJson, handleRestoreFromDisk, handleImportFile } = s;
  return (
    <>
          {/* 2. Export & Backup Section */}
          {activeSection === 'backup' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-base font-bold text-lira-text">Export, Backup &amp; Local Disk Sync</h3>
                <p className="text-xs text-lira-muted mt-1">
                  Connect directly to the local disk synchronization service to protect, export, or restore your workspace.
                </p>
              </div>

              <DiskStatusCard syncState={syncState} />

              {/* Action Buttons Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <BackupAction
                  onClick={handleBackupToDisk}
                  disabled={backupLoading}
                  buttonClass="bg-lira-blue-light hover:brightness-95 text-lira-blue border-lira-border"
                  icon={<Save className={`w-4 h-4 ${backupLoading ? 'animate-spin' : ' transition-transform'}`} />}
                  title="Backup Now" hint="Sync database to PC disk" hintClass="text-lira-blue"
                  badge="Disk Save" badgeClass="bg-lira-blue text-lira-on-blue"
                />
                <BackupAction
                  onClick={handleExportBackupJson}
                  buttonClass={NEUTRAL}
                  icon={<Download className="w-4 h-4 text-emerald-600 transition-transform" />}
                  title="Export Backup JSON" hint="Download single backup file" hintClass="text-lira-muted"
                  badge="Download" badgeClass="bg-emerald-600 text-white"
                />
                <BackupAction
                  onClick={handleRestoreFromDisk}
                  disabled={restoreLoading}
                  buttonClass="bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200"
                  icon={<RefreshCw className={`w-4 h-4 text-amber-700 ${restoreLoading ? 'animate-spin' : ' transition-transform duration-500'}`} />}
                  title="Restore From Disk" hint="Reload IndexedDB from disk" hintClass="text-amber-700"
                  badge="Reload" badgeClass="bg-amber-600 text-white"
                />
                <BackupAction
                  onClick={() => fileInputRef.current?.click()}
                  disabled={restoreLoading}
                  buttonClass={NEUTRAL}
                  icon={<Upload className="w-4 h-4 text-lira-blue transition-transform" />}
                  title="Import Backup File" hint="Restore & overwrite data" hintClass="text-lira-muted"
                  badge="Browse" badgeClass="bg-lira-blue text-lira-on-blue"
                />
              </div>

              {/* Hidden file input for import */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                onChange={handleImportFile}
                className="hidden"
              />

              {importStatus && (
                <div className={`p-3 rounded-lg text-xs font-medium border ${
                  !importStatus.startsWith('Error')
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-red-50 text-red-800 border-red-200'
                }`}>
                  {importStatus}
                </div>
              )}
            </div>
          )}
    </>
  );
}
