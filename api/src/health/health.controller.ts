import { Controller, Get, Header, Inject, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { MetricsGuard } from './metrics.guard';
import { MetricsService } from '../observability/metrics.service';

/**
 * Liveness, readiness and counters. These sit outside /api, and the public site's web server never forwards them.
 * /health and /ready are open on purpose: the platform's probes call them without signing in, and they reveal nothing.
 */
@Controller()
export class HealthController {
  private readonly db: DbService;
  private readonly metrics: MetricsService;

  constructor(@Inject(DbService) db: DbService, @Inject(MetricsService) metrics: MetricsService) {
    this.db = db;
    this.metrics = metrics;
  }

  /** Public on purpose: the platform's liveness probe has no session. The process is up. It checks nothing else, so a database outage does not make the platform restart a healthy process. */
  @Get('health')
  health() {
    return { status: 'ok' };
  }

  /** Public on purpose, like /health: the platform's readiness probe has no session, and the answer only says whether the database responds. */
  @Get('ready')
  async ready() {
    const up = await this.db.ping();
    this.metrics.inc('ready_checks_total', { database: up ? 'up' : 'down' });
    if (!up) throw new ServiceUnavailableException('The database is not answering.');
    return { status: 'ready', database: 'up' };
  }

  /** Counters for a scraper that sends the metrics token (MetricsGuard); a second lock behind the web server not forwarding it. */
  @Get('metrics')
  @UseGuards(MetricsGuard)
  @Header('Content-Type', 'text/plain; version=0.0.4')
  counters() {
    return this.metrics.render();
  }
}
