import { type CanActivate, type ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CONFIG, type Config } from '../config';
import { AuthService, type Me } from './auth.service';
import { cookieName, sessionCookie, tokenFromCookieHeader } from './session';

export interface AuthedRequest extends Request { me: Me; sessionId: string }

/** Every route behind it needs a live session. The server decides who is calling; the page hiding a button is not a control. */
@Injectable()
export class SessionGuard implements CanActivate {
  private readonly auth: AuthService;
  private readonly config: Config;

  constructor(@Inject(AuthService) auth: AuthService, @Inject(CONFIG) config: Config) {
    this.auth = auth;
    this.config = config;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<AuthedRequest>();
    const found = await this.auth.authenticate(tokenFromCookieHeader(request.headers.cookie, cookieName(this.config.cookieSecure)));
    if (!found) throw new UnauthorizedException('You are not signed in.');
    request.me = found.me;
    request.sessionId = found.sessionId;
    // Appended, never set, so a cookie another part of the answer sends is kept. The lifetime is what the session has left, not a new full one.
    if (found.rotated) http.getResponse<Response>().append('Set-Cookie', sessionCookie(found.rotated.token, found.rotated.maxAgeSeconds, this.config.cookieSecure));
    return true;
  }
}
