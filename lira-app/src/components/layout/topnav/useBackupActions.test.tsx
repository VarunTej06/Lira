import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { cleanup, click, mount, q, wait } from '../../../test/render';

const exportBackup = vi.fn();
const importBackup = vi.fn();
const unsubscribe = vi.fn();
let pushSync: (s: { status: string; lastSaved: Date | null; filePath: string }) => void = () => undefined;
vi.mock('../../../db/storageService', () => ({ exportBackup: () => exportBackup(), importBackup: (f: File) => importBackup(f) }));
vi.mock('../../../services/localDiskSync', () => ({ subscribeToSyncStatus: (cb: typeof pushSync) => { pushSync = cb; return unsubscribe; } }));

import { useBackupActions } from './useBackupActions';

afterEach(() => { cleanup(); vi.useRealTimers(); exportBackup.mockReset(); importBackup.mockReset(); unsubscribe.mockReset(); });

function Probe() {
  const b = useBackupActions();
  const { fileRef } = b;
  return (
    <div>
      <span data-testid="toast">{b.toast ? `${b.toast.type}:${b.toast.message}` : ''}</span>
      <span data-testid="status">{b.importStatus ?? ''}</span>
      <span data-testid="busy">{String(b.importing)}</span>
      <span data-testid="sync">{b.syncState.status}</span>
      <input data-testid="file" type="file" ref={fileRef} onChange={b.handleImport} />
      <button type="button" data-testid="export" onClick={() => { void b.handleExport(); }} />
    </div>
  );
}
const text = (id: string) => q(`[data-testid="${id}"]`)?.textContent;
async function pick(file: File | null) {
  const input = q<HTMLInputElement>('[data-testid="file"]');
  Object.defineProperty(input, 'files', { value: file ? [file] : [], configurable: true });
  await act(async () => { input?.dispatchEvent(new Event('change', { bubbles: true })); await wait(0); });
}

describe('useBackupActions', () => {
  it('reports what an import brought in', async () => {
    importBackup.mockResolvedValue({ spaces: 2, issues: 9 });
    mount(<Probe />);
    await pick(new File(['{}'], 'b.json'));
    expect(text('status')).toBe('Imported 2 spaces and 9 issues!');
    expect(text('toast')).toBe('success:Imported 2 spaces and 9 issues!');
    expect(text('busy')).toBe('false');
  });
  it('shows the reason when an import fails, and a generic one for a non-error', async () => {
    importBackup.mockRejectedValueOnce(new Error('bad file'));
    mount(<Probe />);
    await pick(new File(['x'], 'b.json'));
    expect(text('toast')).toBe('error:Import failed: bad file');
    expect(text('status')).toBe('Error: Import failed: bad file');
    importBackup.mockRejectedValueOnce('nope');
    await pick(new File(['x'], 'b.json'));
    expect(text('toast')).toBe('error:Import failed: Unknown error');
  });
  it('does nothing when no file was chosen', async () => {
    mount(<Probe />);
    await pick(null);
    expect(importBackup).not.toHaveBeenCalled();
    expect(text('status')).toBe('');
  });
  it('confirms an export, and reports a failed one', async () => {
    exportBackup.mockResolvedValueOnce(undefined);
    mount(<Probe />);
    await click(q('[data-testid="export"]'));
    expect(text('toast')).toContain('success:Backup downloaded');
    exportBackup.mockRejectedValueOnce(new Error('disk full'));
    await click(q('[data-testid="export"]'));
    expect(text('toast')).toBe('error:Export failed: disk full');
    exportBackup.mockRejectedValueOnce(42);
    await click(q('[data-testid="export"]'));
    expect(text('status')).toBe('Error: Export failed: Unknown error');
  });
  it('clears the toast after a few seconds', async () => {
    vi.useFakeTimers();
    exportBackup.mockResolvedValue(undefined);
    mount(<Probe />);
    await act(async () => { q('[data-testid="export"]')?.click(); await vi.advanceTimersByTimeAsync(0); });
    expect(text('toast')).not.toBe('');
    await act(async () => { await vi.advanceTimersByTimeAsync(3600); });
    expect(text('toast')).toBe('');
  });
  it('follows the save state and stops listening on unmount', () => {
    const h = mount(<Probe />);
    expect(text('sync')).toBe('synced');
    act(() => pushSync({ status: 'saving', lastSaved: null, filePath: 'x' }));
    expect(text('sync')).toBe('saving');
    h.unmount();
    expect(unsubscribe).toHaveBeenCalled();
  });
});
