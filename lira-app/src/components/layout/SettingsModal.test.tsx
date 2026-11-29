import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { byText, choose, cleanup, click, mount, q, settle, typeInto, wait } from '../../test/render';
import { must } from '../../utils/must';
import { currentRequest, finish } from '../common/dialogStore';
import { loadLocale, loadNotificationPrefs, loadProfile } from '../../utils/userPrefs';

const saveToDiskNow = vi.fn();
const initLocalDiskSync = vi.fn();
const exportBackup = vi.fn();
const importBackup = vi.fn();
let pushSync: (s: { status: string; lastSaved: Date | null; filePath: string }) => void = () => undefined;
vi.mock('../../services/localDiskSync', () => ({
  saveToDiskNow: () => saveToDiskNow(), initLocalDiskSync: () => initLocalDiskSync(),
  subscribeToSyncStatus: (cb: typeof pushSync) => { pushSync = cb; return () => undefined; },
}));
vi.mock('../../db/storageService', () => ({ exportBackup: () => exportBackup(), importBackup: (f: File) => importBackup(f) }));
vi.mock('qrcode', () => ({ default: { toDataURL: (u: string) => Promise.resolve(`data:image/png;base64,${u.length}`) } }));

import { SettingsModal } from './SettingsModal';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); for (const f of [saveToDiskNow, initLocalDiskSync, exportBackup, importBackup]) f.mockReset(); });

function open(section?: 'backup' | 'profile' | 'general' | 'notifications' | 'devices') {
  const h = { onClose: vi.fn(), onToast: vi.fn() };
  mount(<SettingsModal isOpen initialSection={section} {...h} />);
  return h;
}
const nav = (label: string) => click(must(byText('button', label)));
const field = (label: string) => must(q<HTMLInputElement>(`#${must(byText('label', label)).getAttribute('for')}`));

describe('SettingsModal navigation', () => {
  it('opens on the chosen section and switches with the list on the left', async () => {
    open('profile');
    expect(document.body.textContent).toContain('Personal Profile');
    await nav('General & Locale');
    expect(document.body.textContent).toContain('General Preferences');
    await nav('Notifications');
    expect(document.body.textContent).toContain('Notification Channels');
  });
});

describe('Profile settings', () => {
  it('saves changes, remembers them and closes', async () => {
    const h = open('profile');
    await typeInto(field('Full Name'), 'Maya Rao');
    await typeInto(field('Initials (Avatar)'), 'mr');
    expect(field('Initials (Avatar)').value).toBe('MR');
    await click(must(byText('button', 'Save Changes')));
    expect(loadProfile().name).toBe('Maya Rao');
    expect(h.onClose).toHaveBeenCalled();
  });
  it('just closes when nothing was changed', async () => {
    const h = open('profile');
    const before = loadProfile();
    await click(must(byText('button', 'Save Changes')));
    expect(h.onClose).toHaveBeenCalled();
    expect(loadProfile()).toEqual(before);
  });
  it('does not save a profile with an empty name', async () => {
    const h = open('profile');
    await typeInto(field('Full Name'), '   ');
    const form = must(q<HTMLFormElement>('form'));
    await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await wait(0); });
    expect(h.onClose).not.toHaveBeenCalled();
    expect(loadProfile().name.trim()).not.toBe('');
  });
});

describe('General settings', () => {
  it('saves a new language and time zone and closes', async () => {
    const h = open('general');
    await choose(q<HTMLSelectElement>('#general-section-display-language'), 'de');
    await choose(q<HTMLSelectElement>('#general-section-time-zone'), 'UTC');
    await click(must(byText('button', 'Save General Settings')));
    expect(loadLocale()).toMatchObject({ language: 'de', timeZone: 'UTC' });
    expect(h.onClose).toHaveBeenCalled();
  });
  it('closes without saving when nothing was changed', async () => {
    const h = open('general');
    const before = loadLocale();
    await click(must(byText('button', 'Save General Settings')));
    expect(h.onClose).toHaveBeenCalled();
    expect(loadLocale()).toEqual(before);
  });
});

describe('Notification settings', () => {
  it('saves a changed choice and closes', async () => {
    const h = open('notifications');
    const sound = must(q<HTMLInputElement>('input[type="checkbox"]:nth-of-type(1)', must(byText('label', /Sound Feedback/))));
    const was = loadNotificationPrefs().soundFeedback;
    await click(must(byText('label', /Sound Feedback/)));
    expect(sound.checked).toBe(!was);
    await click(must(byText('button', 'Save Changes')));
    expect(loadNotificationPrefs().soundFeedback).toBe(!was);
    expect(h.onClose).toHaveBeenCalled();
  });
  it('closes without saving when nothing was changed', async () => {
    const h = open('notifications');
    const before = loadNotificationPrefs();
    await click(must(byText('button', 'Save Changes')));
    expect(h.onClose).toHaveBeenCalled();
    expect(loadNotificationPrefs()).toEqual(before);
  });
});

describe('Backup settings', () => {
  it('shows where the workspace is stored and the live save state', async () => {
    open('backup');
    expect(document.body.textContent).toContain('● Connected & Synced');
    act(() => pushSync({ status: 'saving', lastSaved: null, filePath: 'data/x' }));
    expect(document.body.textContent).toContain('Saving…');
    act(() => pushSync({ status: 'error', lastSaved: new Date(2026, 5, 1, 10, 30), filePath: 'data/x' }));
    expect(document.body.textContent).toContain('Sync Error');
    expect(document.body.textContent).toContain('Last disk save');
  });
  it('backs up to disk and says so, and says so when it fails', async () => {
    const h = open('backup');
    saveToDiskNow.mockResolvedValueOnce(true);
    await click(must(byText('button', /Backup Now/)));
    expect(h.onToast).toHaveBeenLastCalledWith('Backup successfully saved to local PC disk (data/spaces/*.json)!', 'success');
    expect(document.body.textContent).toContain('Workspace saved to local PC disk successfully.');
    saveToDiskNow.mockResolvedValueOnce(false);
    await click(must(byText('button', /Backup Now/)));
    expect(h.onToast).toHaveBeenLastCalledWith('Failed to backup to disk. Please check console.', 'error');
    expect(document.body.textContent).toContain('Error: could not save the backup to disk.');
  });
  it('downloads a backup file, and reports a failed download', async () => {
    const h = open('backup');
    exportBackup.mockResolvedValueOnce(undefined);
    await click(must(byText('button', /Export Backup JSON/)));
    expect(h.onToast).toHaveBeenLastCalledWith('Unified JSON backup downloaded and synced to disk!', 'success');
    exportBackup.mockRejectedValueOnce(new Error('disk full'));
    await click(must(byText('button', /Export Backup JSON/)));
    expect(h.onToast).toHaveBeenLastCalledWith('Export failed: disk full', 'error');
  });
  it('restores from disk only after the person confirms', async () => {
    const h = open('backup');
    await click(must(byText('button', /Restore From Disk/)));
    finish(must(currentRequest()), false);
    await settle(5);
    expect(initLocalDiskSync).not.toHaveBeenCalled();
    initLocalDiskSync.mockResolvedValueOnce(undefined);
    await click(must(byText('button', /Restore From Disk/)));
    finish(must(currentRequest()), true);
    await settle(5);
    expect(h.onToast).toHaveBeenLastCalledWith('Workspace successfully reloaded and restored from PC disk!', 'success');
  });
  it('reports a restore that fails', async () => {
    const h = open('backup');
    initLocalDiskSync.mockRejectedValueOnce(new Error('no folder'));
    await click(must(byText('button', /Restore From Disk/)));
    finish(must(currentRequest()), true);
    await settle(5);
    expect(h.onToast).toHaveBeenLastCalledWith('Restore failed: no folder', 'error');
    expect(document.body.textContent).toContain('Error: could not restore the workspace from disk.');
  });
  async function pick(file: File | null) {
    const input = must(q<HTMLInputElement>('input[type="file"]'));
    Object.defineProperty(input, 'files', { value: file ? [file] : [], configurable: true });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); await wait(0); });
  }
  it('imports a backup file and says what came in', async () => {
    const h = open('backup');
    importBackup.mockResolvedValueOnce({ spaces: 2, issues: 5 });
    await pick(new File(['{}'], 'b.json'));
    expect(h.onToast).toHaveBeenLastCalledWith('Restored 2 spaces and 5 issues!', 'success');
    expect(document.body.textContent).toContain('Successfully imported 2 spaces and 5 issues.');
  });
  it('shows the reason for a rejected import, and ignores an empty choice', async () => {
    const h = open('backup');
    importBackup.mockRejectedValueOnce(new Error('Not a Lira backup'));
    await pick(new File(['x'], 'b.json'));
    expect(h.onToast).toHaveBeenLastCalledWith('Import failed: Not a Lira backup', 'error');
    h.onToast.mockClear();
    await pick(null);
    expect(h.onToast).not.toHaveBeenCalled();
  });
  it('opens the file chooser from the import button', async () => {
    open('backup');
    const input = must(q<HTMLInputElement>('input[type="file"]'));
    const open_ = vi.spyOn(input, 'click').mockImplementation(() => undefined);
    await click(must(byText('button', /Import Backup File/)));
    expect(open_).toHaveBeenCalled();
  });
});

describe('Other devices settings', () => {
  const lan = (body: unknown, ok = true) => vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok, json: () => Promise.resolve(body) })));
  it('shows a private link with its QR code, and copies it', async () => {
    lan({ lan: true, urls: ['http://192.168.1.5:5173/?t=abc'] });
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    open('devices');
    await settle(20);
    expect(must(q<HTMLInputElement>('input[aria-label="Private link"]')).value).toBe('http://192.168.1.5:5173/?t=abc');
    expect(q('img[alt="QR code of the private link"]')).not.toBeNull();
    await click(must(byText('button', /Copy link/)));
    expect(writeText).toHaveBeenCalledWith('http://192.168.1.5:5173/?t=abc');
    expect(document.body.textContent).toContain('Copied');
  });
  it('explains how to switch network access on when it is off', async () => {
    lan({ lan: false, urls: [] });
    open('devices');
    await settle(20);
    expect(document.body.textContent).toContain('Network access is off.');
    expect(document.body.textContent).toContain('npm run dev:lan');
  });
  it('says no address was found when the computer has none', async () => {
    lan({ lan: true, urls: [] });
    open('devices');
    await settle(20);
    expect(document.body.textContent).toContain('No network address found.');
  });
  it('says the page only works on the computer running Liraspaces when the server refuses', async () => {
    lan({}, false);
    open('devices');
    await settle(20);
    expect(document.body.textContent).toContain('can only be opened on the computer that runs Liraspaces');
  });
  it('keeps the link on screen to copy by hand when the clipboard refuses', async () => {
    lan({ lan: true, urls: ['http://10.0.0.2:5173/'] });
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
    open('devices');
    await settle(20);
    await click(must(byText('button', /Copy link/)));
    expect(document.body.textContent).not.toContain('Copied');
    expect(q('input[aria-label="Private link"]')).not.toBeNull();
  });
});
