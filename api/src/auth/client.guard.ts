import { type CanActivate, type ExecutionContext, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { CONFIG, type Config } from '../config';
import { checkRequest } from './csrf';

/**
 * The CSRF defence: no token to carry. A call that changes something must name one of our own origins (a forged or missing Origin is refused)
 * and send a header a plain form cannot, and the session cookie is SameSite=Lax so other sites do not send it on such calls. See csrf.ts.
 */
@Injectable()
export class ClientGuard implements CanActivate {
  private readonly config: Config;

  constructor(@Inject(CONFIG) config: Config) {
    this.config = config;
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (checkRequest(request.method, request.headers, this.config.allowedOrigins) !== 'ok') throw new ForbiddenException('This request did not come from Liraspaces.');
    return true;
  }
}
