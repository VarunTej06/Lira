import { type CanActivate, type ExecutionContext, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { CONFIG, type Config } from '../config';
import { checkRequest } from './csrf';

/** Refuses a call that changes something unless it comes from one of our own pages. See csrf.ts. */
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
