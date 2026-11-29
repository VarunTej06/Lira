import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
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

  constructor(@Inject(DbService) db: DbService, @Inject(MetricsService) metrics: MetricsService) {
    this.db = db;
    this.metrics = metrics;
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
    const out: Record<string, number> = {};
    for (const name of CLEAN) {
      try {
        out[name] = Number((await this.db.query<{ removed: string }>('CALL purge_expired($1, NULL)', [name])).rows[0]?.removed ?? 0);
        this.metrics.inc('maintenance_deleted_total', { table: name });
      } catch (error) {
        out[name] = 0;
        logLine('warn', 'clean-up failed', { table: name, reason: error instanceof Error ? error.name : 'unknown' });
      }
    }
    return out;
  }
}
