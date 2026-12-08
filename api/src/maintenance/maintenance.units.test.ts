import { describe, expect, it, vi } from 'vitest';
import type { DbService } from '../db/db.service';
import type { MetricsService } from '../observability/metrics.service';
import type { AttachmentsService } from '../attachments/attachments.service';
import type { ScanService } from '../attachments/scan.service';
import { MaintenanceService } from './maintenance.service';

const files = (removeAbandoned: () => Promise<number> = async () => 0) => ({ removeAbandoned }) as unknown as AttachmentsService;
const scans = (expireStale: () => Promise<number> = async () => 0) => ({ expireStale }) as unknown as ScanService;
const metrics = () => ({ inc: vi.fn() }) as unknown as MetricsService & { inc: ReturnType<typeof vi.fn> };

describe('MaintenanceService', () => {
  it('purges every table, counts each, and keeps going when one fails', async () => {
    const query = vi.fn(async (_text: string, params?: unknown[]) => {
      if (params?.[0] === 'login_attempts') throw new Error('boom');
      return { rows: [{ removed: params?.[0] === 'sessions' ? '3' : '0' }] };
    });
    const m = metrics();
    const out = await new MaintenanceService({ query } as unknown as DbService, m, files(), scans()).runOnce();
    expect(out).toEqual({ sessions: 3, login_attempts: 0, email_tokens: 0, reminders_sent: 0, invitations: 0, attachments: 0, scan_timeouts: 0 });
    expect(query).toHaveBeenCalledTimes(5);
    expect(m.inc).toHaveBeenCalledTimes(5); // not for the failed table
  });

  it('error: every table failing still answers with zero for each and counts nothing', async () => {
    const query = vi.fn(async () => { throw new Error('down'); });
    const m = metrics();
    const out = await new MaintenanceService({ query } as unknown as DbService, m, files(async () => { throw new Error('down'); }), scans()).runOnce();
    expect(out).toEqual({ sessions: 0, login_attempts: 0, email_tokens: 0, reminders_sent: 0, invitations: 0, attachments: 0, scan_timeouts: 0 });
    expect(m.inc).not.toHaveBeenCalled();
  });

  it('edge case: a table whose purge returns no row counts as zero but is still counted in the metric', async () => {
    const query = vi.fn(async () => ({ rows: [] }));
    const m = metrics();
    const out = await new MaintenanceService({ query } as unknown as DbService, m, files(), scans()).runOnce();
    expect(out.sessions).toBe(0);
    expect(m.inc).toHaveBeenCalledTimes(6);
  });

  it('counts the abandoned uploads that were removed', async () => {
    const m = metrics();
    const out = await new MaintenanceService({ query: async () => ({ rows: [] }) } as unknown as DbService, m, files(async () => 4), scans()).runOnce();
    expect(out.attachments).toBe(4);
    expect(m.inc).toHaveBeenCalledWith('maintenance_deleted_total', { table: 'attachments' });
  });

  it('counts the files whose scan timed out, and a failing expiry gives zero without stopping the tables', async () => {
    const q = { query: async () => ({ rows: [{ removed: '1' }] }) } as unknown as DbService;
    expect((await new MaintenanceService(q, metrics(), files(), scans(async () => 3)).runOnce()).scan_timeouts).toBe(3);
    const out = await new MaintenanceService(q, metrics(), files(), scans(async () => { throw new Error('db down'); })).runOnce();
    expect(out).toMatchObject({ scan_timeouts: 0, sessions: 1 });
  });

  it('error: a failing upload clean-up gives zero, is not counted, and does not stop the tables', async () => {
    const m = metrics();
    const out = await new MaintenanceService({ query: async () => ({ rows: [{ removed: '2' }] }) } as unknown as DbService, m, files(async () => { throw new Error('storage down'); }), scans()).runOnce();
    expect(out).toMatchObject({ sessions: 2, attachments: 0 });
    expect(m.inc).not.toHaveBeenCalledWith('maintenance_deleted_total', { table: 'attachments' });
  });
});
