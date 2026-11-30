import { describe, expect, it, vi } from 'vitest';
import type { DbService } from '../db/db.service';
import type { MetricsService } from '../observability/metrics.service';
import { MaintenanceService } from './maintenance.service';

const metrics = () => ({ inc: vi.fn() }) as unknown as MetricsService & { inc: ReturnType<typeof vi.fn> };

describe('MaintenanceService', () => {
  it('purges every table, counts each, and keeps going when one fails', async () => {
    const query = vi.fn(async (_text: string, params?: unknown[]) => {
      if (params?.[0] === 'login_attempts') throw new Error('boom');
      return { rows: [{ removed: params?.[0] === 'sessions' ? '3' : '0' }] };
    });
    const m = metrics();
    const out = await new MaintenanceService({ query } as unknown as DbService, m).runOnce();
    expect(out).toEqual({ sessions: 3, login_attempts: 0, email_tokens: 0, reminders_sent: 0, invitations: 0 });
    expect(query).toHaveBeenCalledTimes(5);
    expect(m.inc).toHaveBeenCalledTimes(4); // not for the failed table
  });

  it('error: every table failing still answers with zero for each and counts nothing', async () => {
    const query = vi.fn(async () => { throw new Error('down'); });
    const m = metrics();
    const out = await new MaintenanceService({ query } as unknown as DbService, m).runOnce();
    expect(out).toEqual({ sessions: 0, login_attempts: 0, email_tokens: 0, reminders_sent: 0, invitations: 0 });
    expect(m.inc).not.toHaveBeenCalled();
  });

  it('edge case: a table whose purge returns no row counts as zero but is still counted in the metric', async () => {
    const query = vi.fn(async () => ({ rows: [] }));
    const m = metrics();
    const out = await new MaintenanceService({ query } as unknown as DbService, m).runOnce();
    expect(out.sessions).toBe(0);
    expect(m.inc).toHaveBeenCalledTimes(5);
  });
});
