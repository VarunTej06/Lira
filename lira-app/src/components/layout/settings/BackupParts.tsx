import type React from 'react';
import { HardDrive } from 'lucide-react';
import type { SettingsState } from './useSettingsState';

/** Whether the local disk sync is saving, failed, or fine, and where the workspace is stored. */
export function DiskStatusCard({ syncState }: Pick<SettingsState, 'syncState'>) {
  return (
    <div className="p-4 bg-gray-50 rounded-xl border border-lira-border space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <HardDrive className="w-5 h-5 text-emerald-600" />
          <span className="text-sm font-bold text-lira-text">Local PC Storage Engine</span>
        </div>
        <span className={`text-2xs font-semibold px-2.5 py-0.5 rounded-full ${
          syncState.status === 'saving'
            ? 'bg-amber-100 text-amber-800'
            : syncState.status === 'error'
            ? 'bg-red-100 text-red-800'
            : 'bg-emerald-100 text-emerald-800'
        }`}>
          {syncState.status === 'saving' ? 'Saving…' : syncState.status === 'error' ? 'Sync Error' : '● Connected & Synced'}
        </span>
      </div>

      <div className="text-xs text-lira-muted space-y-1">
        <p>
          Storage Path: <code className="bg-white px-1.5 py-0.5 rounded border border-gray-200 font-mono text-2xs text-lira-text">{syncState.filePath}</code>
        </p>
        <p>
          Dual-Sync Snapshot: <code className="bg-white px-1.5 py-0.5 rounded border border-gray-200 font-mono text-2xs text-lira-text">data/lira-workspace.json</code>
        </p>
        {syncState.lastSaved && (
          <p className="text-2xs text-gray-500">
            Last disk save: {new Date(syncState.lastSaved).toLocaleTimeString()} ({new Date(syncState.lastSaved).toLocaleDateString()})
          </p>
        )}
      </div>
    </div>
  );
}

interface BackupActionProps {
  onClick: () => void;
  disabled?: boolean;
  buttonClass: string;
  icon: React.ReactNode;
  title: string;
  hint: string;
  hintClass: string;
  badge: string;
  badgeClass: string;
}

/** One of the four backup buttons: icon, title, hint and a badge naming what it does. */
export function BackupAction({ onClick, disabled, buttonClass, icon, title, hint, hintClass, badge, badgeClass }: BackupActionProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center justify-between p-3.5 border rounded-xl transition-all cursor-pointer font-semibold text-xs group ${buttonClass}`}
    >
      <div className="flex items-center gap-2.5 text-left">
        {icon}
        <div>
          <div className="text-sm font-bold">{title}</div>
          <div className={`text-2xs font-normal ${hintClass}`}>{hint}</div>
        </div>
      </div>
      <span className={`text-3xs px-2 py-0.5 rounded-full font-bold ${badgeClass}`}>
        {badge}
      </span>
    </button>
  );
}
