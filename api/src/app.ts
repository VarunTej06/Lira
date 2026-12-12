import 'reflect-metadata';
import { runInScope, scopeForPath } from './db/scope';
import { NestFactory } from '@nestjs/core';
import { RequestMethod } from '@nestjs/common';
import { json, type NextFunction, type Request, type Response } from 'express';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { appModule } from './app.module';
import type { AppOverrides } from './app.module';
import type { Config } from './config';
import { ErrorsFilter } from './observability/errors.filter';
import { requestLogger } from './observability/log';
import { MetricsService } from './observability/metrics.service';
import { securityHeaders } from './common/securityHeaders';

const BODY_LIMIT = '16kb';
/** A ticket carries its description and comments, and a roadmap is one large value, so these routes (and only these) take a larger body. The schemas cap each field. */
const LARGE_BODY_LIMIT = '512kb';
const LARGE_BODY_ROUTES = /^\/api\/orgs\/[^/]+\/((spaces\/[^/]+\/)?tickets(\/|$)|kv$|objects\/)/;

/** Builds the API. The tests use the same function, so they exercise the settings the real server runs with. */
export async function createApp(config: Config, overrides: AppOverrides = {}): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(appModule(config, overrides), { logger: ['error', 'warn'], bodyParser: false });
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxyHops);
  // Chosen by the full path here, not by a mount path, so the address is never trimmed before the parser sees it.
  const largeBody = json({ limit: LARGE_BODY_LIMIT });
  app.use((req: Request, res: Response, next: NextFunction) => (LARGE_BODY_ROUTES.test(req.path) ? largeBody(req, res, next) : next()));
  app.useBodyParser('json', { limit: BODY_LIMIT });
  app.setGlobalPrefix('api', { exclude: ['health', 'ready', 'metrics', { path: 'internal/*path', method: RequestMethod.ALL }] });
  app.useGlobalFilters(new ErrorsFilter());
  app.use(requestLogger(app.get(MetricsService)));
  app.use(securityHeaders);
  app.use((_req: unknown, res: { setHeader(name: string, value: string): void }, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  // After the body parsers, which call next() from stream events and would lose the scope set before them.
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const scope = scopeForPath(req.path);
    if (scope === undefined) { next(); return; } // not a real organisation id: the database shows nothing
    runInScope(scope, next);
  });
  app.enableShutdownHooks();
  return app;
}
