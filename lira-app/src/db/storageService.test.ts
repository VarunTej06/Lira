import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from './db';
import { exportBackup, importBackup } from './storageService';
import { makeIssue, makeSpace } from '../test/factories';

const collaborators = vi.hoisted(() => ({
  saveToDiskNow: vi.fn(async () => true),
  flushKv: vi.fn(async () => true),
  restoreFromBackup: vi.fn(),
  snapshotForBackup: vi.fn(() => ({ lira_prefs: '{"a":1}' })),
}));
vi.mock('../services/localDiskSync', () => ({ saveToDiskNow: collaborators.saveToDiskNow }));
vi.mock('../services/kvMirror', () => ({
  flushKv: collaborators.flushKv, restoreFromBackup: collaborators.restoreFromBackup, snapshotForBackup: collaborators.snapshotForBackup,
}));

const fileOf = (body: unknown) => new File([typeof body === 'string' ? body : JSON.stringify(body)], 'b.json', { type: 'application/json' });

beforeEach(async () => {
  await db.issues.clear(); await db.spaces.clear();
  vi.clearAllMocks();
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('exporting a backup', () => {
  it('saves to disk first, then downloads one dated file holding the spaces, tickets and settings', async () => {
    await db.spaces.add(makeSpace({ id: undefined, name: 'Alpha' }));
    await db.issues.add(makeIssue({ id: undefined, title: 'Fix it' }));
    let blob: Blob | undefined;
    vi.stubGlobal('URL', { createObjectURL: (b: Blob) => { blob = b; return 'blob:b'; }, revokeObjectURL: vi.fn() });
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });

    await exportBackup();

    expect(collaborators.saveToDiskNow).toHaveBeenCalled();
    expect(names[0]).toMatch(/^lira-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const saved = JSON.parse(await (blob as Blob).text()) as { spaces: { name: string }[]; issues: { title: string }[]; kv: Record<string, string> };
    expect(saved.spaces.map(s => s.name)).toEqual(['Alpha']);
    expect(saved.issues.map(i => i.title)).toEqual(['Fix it']);
    expect(saved.kv).toEqual({ lira_prefs: '{"a":1}' });
  });
});

describe('importing a backup', () => {
  it('replaces the workspace with the file, turns dates back into dates, and saves the result to disk', async () => {
    await db.spaces.add(makeSpace({ id: undefined, name: 'Old' }));
    const space = { ...makeSpace({ id: 7, name: 'New' }), createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z' };
    const issue = { ...makeIssue({ id: 70, spaceId: 7 }), createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', dueDate: '2026-02-01T00:00:00.000Z' };
    const counts = await importBackup(fileOf({ version: '1.1.0', spaces: [space], issues: [issue] }));
    expect(counts).toEqual({ spaces: 1, issues: 1 });
    expect((await db.spaces.toArray()).map(s => s.name)).toEqual(['New']);
    const stored = await db.issues.get(70);
    expect(stored?.dueDate).toBeInstanceOf(Date);
    expect(stored?.startDate).toBeUndefined();
    expect(collaborators.saveToDiskNow).toHaveBeenCalledTimes(1);
    expect(collaborators.restoreFromBackup).not.toHaveBeenCalled();
  });

  it('also restores settings when the file carries them, and reloads the page after a moment', async () => {
    const timer = vi.spyOn(globalThis, 'setTimeout').mockImplementation((() => 0) as unknown as typeof setTimeout);
    await importBackup(fileOf({ spaces: [], issues: [], kv: { lira_prefs: '1' } }));
    expect(collaborators.restoreFromBackup).toHaveBeenCalledWith({ lira_prefs: '1' });
    expect(timer.mock.calls.some(c => c[1] === 1500)).toBe(true);
  });

  it('refuses a file that is not a backup and leaves the current data alone', async () => {
    await db.spaces.add(makeSpace({ id: undefined, name: 'Keep' }));
    await expect(importBackup(fileOf({ spaces: [] }))).rejects.toThrow('Invalid backup file format');
    expect((await db.spaces.toArray()).map(s => s.name)).toEqual(['Keep']);
  });

  it('refuses a file that is not JSON at all', async () => {
    await expect(importBackup(fileOf('not json {'))).rejects.toThrow();
    expect(collaborators.saveToDiskNow).not.toHaveBeenCalled();
  });

  it('reports a file that cannot be read', async () => {
    vi.spyOn(FileReader.prototype, 'readAsText').mockImplementation(function (this: FileReader) { queueMicrotask(() => this.onerror?.(new ProgressEvent('error') as ProgressEvent<FileReader>)); });
    await expect(importBackup(fileOf('{}'))).rejects.toThrow('Failed to read file');
  });
});
