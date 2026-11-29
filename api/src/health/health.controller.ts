import { Controller, Get, Header, Headers, Inject, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { CONFIG, type Config } from '../config';
import { DbService } from '../db/db.service';
import { bearerMatches } from './metrics-auth';
import { MetricsService } from '../observability/metrics.service';

/**
 * Liveness, readiness and counters. These sit outside /api, and the public site's web server never forwards them.
 * /health and /ready are open on purpose: the platform's probes call them without signing in, and they reveal nothing.
 */
@Controller()
export class HealthController {
  constructor(
    @Inject(DbService) private readonly db: DbService, @Inject(MetricsService) private readonly metrics: MetricsService, @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** The process is up. It checks nothing else, so a database outage does not make the platform restart a healthy process. */
  @Get('health')
  health() {
    return { status: 'ok' };
  }

  /** Ready to take traffic: the database answers. */
  @Get('ready')
  async ready() {
    const up = await this.db.ping();
    this.metrics.inc('ready_checks_total', { database: up ? 'up' : 'down' });
    if (!up) throw new ServiceUnavailableException('The database is not answering.');
    return { status: 'ready', database: 'up' };
  }

  /** Counters for a scraper that sends the metrics token; a second lock behind the web server not forwarding it. */
  @Get('metrics')
  @Header('Content-Type', 'text/plain; version=0.0.4')
  counters(@Headers('authorization') authorization: string | undefined) {
    if (!this.config.metricsToken) throw new NotFoundException();
    if (!bearerMatches(authorization, this.config.metricsToken)) throw new UnauthorizedException('The metrics token is missing or wrong.');
    return this.metrics.render();
  }
}
