import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushKv, isMirroredKey, refreshSharedKv, resetHostedKv, startHostedKv } from './kvMirror';

const api = vi.hoisted(() => ({ readKv: vi.fn(), writeKv: vi.fn(), listObjects: vi.fn(), saveObject: vi.fn(), deleteObject: vi.fn() }));
vi.mock('./workspaceApi', () => api);
vi.mock('../utils/edition', () => ({ isHosted: () => true }));

const ok = <T,>(data: T) => ({ ok: true as const, data });
const SPRINT_KEYS = ['lira_sprint_meta', 'lira_planned_sprints', 'lira_deleted_sprints', 'lira_sprint_defs'];

beforeEach(() => {
  localStorage.clear(); resetHostedKv(); Object.values(api).forEach(f => { f.mockReset(); });
  api.writeKv.mockResolvedValue(ok(undefined)); api.listObjects.mockResolvedValue(ok([]));
});
afterEach(() => resetHostedKv());

describe('the hosted edition and the old sprint values', () => {
  it('does not treat the four sprint keys as mirrored, and still mirrors the rest', () => {
    for (const k of SPRINT_KEYS) expect(isMirroredKey(k)).toBe(false);
    expect(isMirroredKey('lira_standups')).toBe(true);
  });

  it('does not read them from the server', async () => {
    api.readKv.mockResolvedValue(ok({ shared: { lira_sprint_meta: '{"all:2026-12":{"goal":"old"}}', lira_standups: '[]' }, mine: {} }));
    await startHostedKv('org-1');
    expect(localStorage.getItem('lira_sprint_meta')).toBeNull();
    expect(localStorage.getItem('lira_standups')).toBe('[]');
  });

  it('never writes them, and never deletes the old copy the server still holds (edge case)', async () => {
    api.readKv.mockResolvedValue(ok({ shared: { lira_sprint_defs: '{}', lira_standups: '[]' }, mine: {} }));
    await startHostedKv('org-1');
    for (const k of SPRINT_KEYS) localStorage.setItem(k, '[]');
    await flushKv();
    expect(api.writeKv).not.toHaveBeenCalled();
    localStorage.setItem('lira_standups', '[1]');
    await flushKv();
    expect(api.writeKv).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(api.writeKv.mock.calls)).not.toContain('lira_sprint');
  });

  it('ignores them when the shared settings change on the server', async () => {
    api.readKv.mockResolvedValueOnce(ok({ shared: { lira_standups: '[]' }, mine: {} }));
    await startHostedKv('org-1');
    api.readKv.mockResolvedValueOnce(ok({ shared: { lira_standups: '[]', lira_sprint_meta: '{}' }, mine: {} }));
    await refreshSharedKv();
    expect(localStorage.getItem('lira_sprint_meta')).toBeNull();
  });
});
