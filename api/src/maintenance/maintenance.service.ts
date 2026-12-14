import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { AttachmentsService } from '../attachments/attachments.service';
import { ScanService } from '../attachments/scan.service';
import { CONFIG, type Config } from '../config';
import { DbService } from '../db/db.service';
import { runInScope } from '../db/scope';
import { logLine } from '../observability/log';
import { MetricsService } from '../observability/metrics.service';

const EVERY_MS = 60 * 60_000;
/** A file gets one minute to be scanned, so the check for those that did not make it runs every minute. */
const SCAN_EVERY_MS = 60_000;

/** The tables cleared, one call each. How long each keeps its rows is in database/procedures/purge_expired.sql. */
const CLEAN = ['sessions', 'login_attempts', 'email_tokens', 'reminders_sent', 'invitations', 'standup_entries', 'ai_previews', 'ai_undo'] as const;

/** Once an hour, clears out what has expired; once a minute, gives up on scans that took too long. Failing here never affects a request. */
@Injectable()
export class MaintenanceService implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;
  private scanTimer: NodeJS.Timeout | undefined;

  private readonly db: DbService;
  private readonly metrics: MetricsService;
  private readonly files: AttachmentsService;
  private readonly scans: ScanService;
  private readonly config: Config;

  constructor(@Inject(DbService) db: DbService, @Inject(MetricsService) metrics: MetricsService, @Inject(AttachmentsService) files: AttachmentsService, @Inject(ScanService) scans: ScanService, @Inject(CONFIG) config: Config) {
    this.config = config;
    this.scans = scans;
    this.db = db;
    this.metrics = metrics;
    this.files = files;
  }

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => { void this.runOnce().catch(() => undefined); }, EVERY_MS);
    this.timer.unref();
    this.scanTimer = setInterval(() => { void this.expireScans(); }, SCAN_EVERY_MS);
    this.scanTimer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
    clearInterval(this.scanTimer);
  }

  /** Deletes the expired rows of each table. Returns how many went from each. */
  runOnce(): Promise<Record<string, number>> {
    return runInScope('all', () => this.clean()); // the clean-up covers every organisation
  }

  private async clean(): Promise<Record<string, number>> {
    // Each query runs in its own pooled transaction, so the tables can be cleared at the same time.
    const names = [...CLEAN, 'idle_sessions', 'attachments'];
    const run: Record<string, () => Promise<number>> = { attachments: () => this.files.removeAbandoned(), idle_sessions: () => this.idleSessions() };
    const removed = await Promise.all(names.map(name => run[name] ? this.counted(name, run[name]) : this.purge(name)));
    return Object.fromEntries(names.map((name, i) => [name, removed[i]]));
  }

  /** Files that got no scan answer within a minute become "could not be checked". Not a deletion, so it is counted by the scan metric, not the clean-up one. */
  async expireScans(): Promise<number> {
    try {
      return await runInScope('all', () => this.scans.expireStale());
    } catch (error) {
      logLine('warn', 'could not expire stale scans', { reason: error instanceof Error ? error.name : 'unknown' });
      return 0;
    }
  }

  /** Sessions left alone past their idle limit are refused anyway; this removes them from the person's list. The limits are the settings the log-in check uses. */
  private async idleSessions(): Promise<number> {
    const gone = await this.db.query(
      'DELETE FROM sessions WHERE last_seen_at < now() - CASE WHEN remember THEN make_interval(days => $2) ELSE make_interval(mins => $1) END',
      [this.config.sessionIdleMinutes, this.config.rememberIdleDays]);
    return gone.rowCount ?? 0;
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
