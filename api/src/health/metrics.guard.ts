import { type CanActivate, type ExecutionContext, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { CONFIG, type Config } from '../config';
import { bearerMatches } from './metrics-auth';

/** Lets only a scraper that sends the metrics token read /metrics. With no token set the route does not exist (404). */
@Injectable()
export class MetricsGuard implements CanActivate {
  private readonly config: Config;

  constructor(@Inject(CONFIG) config: Config) {
    this.config = config;
  }

  canActivate(context: ExecutionContext): boolean {
    const token = this.config.metricsToken;
    if (!token) throw new NotFoundException();
    if (!bearerMatches(context.switchToHttp().getRequest<Request>().headers.authorization, token)) throw new UnauthorizedException('The metrics token is missing or wrong.');
    return true;
  }
}
