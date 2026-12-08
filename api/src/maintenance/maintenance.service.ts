import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { AttachmentsService } from '../attachments/attachments.service';
import { ScanService } from '../attachments/scan.service';
import { DbService } from '../db/db.service';
import { runInScope } from '../db/scope';
import { logLine } from '../observability/log';
import { MetricsService } from '../observability/metrics.service';

const EVERY_MS = 60 * 60_000;

/** The tables cleared, one call each. How long each keeps its rows is in database/procedures/purge_expired.sql. */
const CLEAN = ['sessions', 'login_attempts', 'email_tokens', 'reminders_sent', 'invitations'] as const;

/** Once an hour, clears out what has expired. Failing here never affects a request. */
@Injectable()
export class MaintenanceService implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;

  private readonly db: DbService;
  private readonly metrics: MetricsService;
  private readonly files: AttachmentsService;
  private readonly scans: ScanService;

  constructor(@Inject(DbService) db: DbService, @Inject(MetricsService) metrics: MetricsService, @Inject(AttachmentsService) files: AttachmentsService, @Inject(ScanService) scans: ScanService) {
    this.scans = scans;
    this.db = db;
    this.metrics = metrics;
    this.files = files;
  }

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => { void this.runOnce().catch(() => undefined); }, EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void { clearInterval(this.timer); }

  /** Deletes the expired rows of each table. Returns how many went from each. */
  runOnce(): Promise<Record<string, number>> {
    return runInScope('all', () => this.clean()); // the clean-up covers every organisation
  }

  private async clean(): Promise<Record<string, number>> {
    // Each query runs in its own pooled transaction, so the tables can be cleared at the same time.
    const names = [...CLEAN, 'attachments'];
    const [timedOut, ...removed] = await Promise.all([this.expireScans(), ...names.map(name => name === 'attachments' ? this.counted(name, () => this.files.removeAbandoned()) : this.purge(name))]);
    return { ...Object.fromEntries(names.map((name, i) => [name, removed[i]])), scan_timeouts: timedOut };
  }

  /** Files that never got a scan answer become "could not be checked". Not a deletion, so it is counted by the scan metric, not the clean-up one. */
  private async expireScans(): Promise<number> {
    try {
      return await this.scans.expireStale();
    } catch (error) {
      logLine('warn', 'could not expire stale scans', { reason: error instanceof Error ? error.name : 'unknown' });
      return 0;
    }
  }

  private purge(name: string): Promise<number> {
    return this.counted(name, async () => Number((await this.db.query<{ removed: string }>('CALL purge_expired($1, NULL)', [name])).rows[0]?.removed ?? 0));
  }

  private async counted(name: string, run: () => Promise<number>): Promise<number> {
    try {
      const removed = await run();
      this.metrics.inc('maintenance_deleted_total', { table: name });
      return removed;
    } catch (error) {
      logLine('warn', 'clean-up failed', { table: name, reason: error instanceof Error ? error.name : 'unknown' });
      return 0;
    }
  }
}
