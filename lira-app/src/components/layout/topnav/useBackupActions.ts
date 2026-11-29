import type React from 'react';
import { useState, useCallback, useEffect, useRef } from 'react';
import { exportBackup, importBackup } from '../../../db/storageService';
import { subscribeToSyncStatus } from '../../../services/localDiskSync';

export type NavToast = { message: string; type: 'success' | 'error' };

/** The top bar's toast, the backup import/export it runs, and the local-disk save state it shows. */
export function useBackupActions() {
  const [toast, setToast] = useState<NavToast | null>(null);
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<{ status: string; lastSaved: Date | null; filePath: string }>({
    status: 'synced',
    lastSaved: null,
    filePath: 'data/lira-workspace.json',
  });
  const fileRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    return subscribeToSyncStatus(setSyncState);
  }, []);

  const handleImport = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportStatus(null);
    try {
      const result = await importBackup(file);
      const msg = `Imported ${result.spaces} spaces and ${result.issues} issues!`;
      setImportStatus(msg);
      showToast(msg, 'success');
    } catch (err) {
      const errText = `Import failed: ${err instanceof Error ? err.message : 'Unknown error'}`;
      setImportStatus(`Error: ${errText}`);
      showToast(errText, 'error');
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }, [showToast]);

  const handleExport = useCallback(async () => {
    try {
      await exportBackup();
      const msg = 'Backup downloaded & synced to PC disk (data/spaces/*.json)!';
      setImportStatus(msg);
      showToast(msg, 'success');
    } catch (err) {
      const errText = `Export failed: ${err instanceof Error ? err.message : 'Unknown error'}`;
      setImportStatus(`Error: ${errText}`);
      showToast(errText, 'error');
    }
  }, [showToast]);

  return { toast, showToast, importing, importStatus, setImportStatus, syncState, fileRef, handleImport, handleExport };
}
