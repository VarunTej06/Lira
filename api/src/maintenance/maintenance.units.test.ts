import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DbService } from '../db/db.service';
import type { MetricsService } from '../observability/metrics.service';
import type { AttachmentsService } from '../attachments/attachments.service';
import type { ScanService } from '../attachments/scan.service';
import type { Config } from '../config';
import { MaintenanceService } from './maintenance.service';

const files = (removeAbandoned: () => Promise<number> = async () => 0) => ({ removeAbandoned }) as unknown as AttachmentsService;
const scans = (expireStale: () => Promise<number> = async () => 0) => ({ expireStale }) as unknown as ScanService;
const config = { sessionIdleMinutes: 30, rememberIdleDays: 3 } as Config;
const make = (db: DbService, m: MetricsService, f: AttachmentsService, s: ScanService) => new MaintenanceService(db, m, f, s, config);
const metrics = () => ({ inc: vi.fn() }) as unknown as MetricsService & { inc: ReturnType<typeof vi.fn> };

describe('MaintenanceService', () => {
  it('purges every table, counts each, and keeps going when one fails', async () => {
    const query = vi.fn(async (_text: string, params?: unknown[]) => {
      if (params?.[0] === 'login_attempts') throw new Error('boom');
      return { rows: [{ removed: params?.[0] === 'sessions' ? '3' : '0' }] };
    });
    const m = metrics();
    const out = await make({ query } as unknown as DbService, m, files(), scans()).runOnce();
    expect(out).toEqual({ sessions: 3, login_attempts: 0, email_tokens: 0, reminders_sent: 0, invitations: 0, standup_entries: 0, ai_previews: 0, ai_undo: 0, idle_sessions: 0, attachments: 0 });
    expect(query).toHaveBeenCalledTimes(9);
    expect(m.inc).toHaveBeenCalledTimes(9); // not for the failed table
  });

  it('error: every table failing still answers with zero for each and counts nothing', async () => {
    const query = vi.fn(async () => { throw new Error('down'); });
    const m = metrics();
    const out = await make({ query } as unknown as DbService, m, files(async () => { throw new Error('down'); }), scans()).runOnce();
    expect(out).toEqual({ sessions: 0, login_attempts: 0, email_tokens: 0, reminders_sent: 0, invitations: 0, standup_entries: 0, ai_previews: 0, ai_undo: 0, idle_sessions: 0, attachments: 0 });
    expect(m.inc).not.toHaveBeenCalled();
  });

  it('edge case: a table whose purge returns no row counts as zero but is still counted in the metric', async () => {
    const query = vi.fn(async () => ({ rows: [] }));
    const m = metrics();
    const out = await make({ query } as unknown as DbService, m, files(), scans()).runOnce();
    expect(out.sessions).toBe(0);
    expect(m.inc).toHaveBeenCalledTimes(10);
  });

  it('counts the abandoned uploads that were removed', async () => {
    const m = metrics();
    const out = await make({ query: async () => ({ rows: [] }) } as unknown as DbService, m, files(async () => 4), scans()).runOnce();
    expect(out.attachments).toBe(4);
    expect(m.inc).toHaveBeenCalledWith('maintenance_deleted_total', { table: 'attachments' });
  });

  it('does not look for timed-out scans in the hourly clean-up, which has its own minute schedule', async () => {
    const expireStale = vi.fn(async () => 3);
    const out = await make({ query: async () => ({ rows: [{ removed: '1' }] }) } as unknown as DbService, metrics(), files(), scans(expireStale)).runOnce();
    expect(expireStale).not.toHaveBeenCalled();
    expect(out).toMatchObject({ sessions: 1 });
  });

  it('counts the files whose scan timed out, and a failing expiry gives zero', async () => {
    const q = {} as unknown as DbService;
    expect(await make(q, metrics(), files(), scans(async () => 3)).expireScans()).toBe(3);
    expect(await make(q, metrics(), files(), scans(async () => { throw new Error('db down'); })).expireScans()).toBe(0);
  });

  describe('the schedule', () => {
    afterEach(() => { vi.useRealTimers(); });

    it('checks the scans every minute, the clean-up every hour, and both stop on shutdown', async () => {
      vi.useFakeTimers();
      const expireStale = vi.fn(async () => 0);
      const query = vi.fn(async () => ({ rows: [{ removed: '0' }] }));
      const service = make({ query } as unknown as DbService, metrics(), files(), scans(expireStale));
      service.onApplicationBootstrap();
      await vi.advanceTimersByTimeAsync(59_000);
      expect(expireStale).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(expireStale).toHaveBeenCalledTimes(1);
      expect(query).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(4 * 60_000);
      expect(expireStale).toHaveBeenCalledTimes(5);
      await vi.advanceTimersByTimeAsync(55 * 60_000);
      expect(query).toHaveBeenCalled();
      service.onModuleDestroy();
      const before = expireStale.mock.calls.length;
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(expireStale).toHaveBeenCalledTimes(before);
    });

    it('error: a failing check does not stop the next one', async () => {
      vi.useFakeTimers();
      const expireStale = vi.fn(async () => { throw new Error('db down'); });
      const service = make({} as unknown as DbService, metrics(), files(), scans(expireStale));
      service.onApplicationBootstrap();
      await vi.advanceTimersByTimeAsync(2 * 60_000);
      expect(expireStale).toHaveBeenCalledTimes(2);
      service.onModuleDestroy();
    });
  });

  it('error: a failing upload clean-up gives zero, is not counted, and does not stop the tables', async () => {
    const m = metrics();
    const out = await make({ query: async () => ({ rows: [{ removed: '2' }] }) } as unknown as DbService, m, files(async () => { throw new Error('storage down'); }), scans()).runOnce();
    expect(out).toMatchObject({ sessions: 2, attachments: 0 });
    expect(m.inc).not.toHaveBeenCalledWith('maintenance_deleted_total', { table: 'attachments' });
  });

  it('removes sessions idle past the limits in one statement, with the idle settings as its only inputs', async () => {
    const query = vi.fn(async (text: string) => (text.startsWith('DELETE FROM sessions') ? { rows: [], rowCount: 4 } : { rows: [{ removed: '0' }] }));
    const out = await make({ query } as unknown as DbService, metrics(), files(), scans()).runOnce();
    expect(out.idle_sessions).toBe(4);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('last_seen_at'), [30, 3]);
  });

  it('error: a failing idle-session delete gives zero and does not stop the other tables', async () => {
    const query = vi.fn(async (text: string) => { if (text.startsWith('DELETE FROM sessions')) throw new Error('down'); return { rows: [{ removed: '1' }] }; });
    const out = await make({ query } as unknown as DbService, metrics(), files(), scans()).runOnce();
    expect(out).toMatchObject({ idle_sessions: 0, sessions: 1 });
  });
});