import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import type { ZodType } from 'zod';
import { must } from '../common/must';
import { CONFIG, type Config } from '../config';
import { AccountService, type Caller } from './account.service';
import { ClientGuard } from './client.guard';
import { RateLimitGuard } from './rate-limit.guard';
import { changePasswordSchema, fieldErrors, reauthSchema } from './schemas';
import { clearedCookie, cookieName, hashToken, tokenFromCookieHeader } from './session';
import type { AuthedRequest } from './session.guard';
import { SessionGuard } from './session.guard';
import { SessionsService } from './sessions.service';

function parse<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw new BadRequestException({ code: 'invalid_input', message: 'Some fields need attention.', fields: fieldErrors(result.error) });
  return result.data;
}

const address = (req: AuthedRequest): string => req.ip ?? 'unknown';

/** A person's own sign-ins and the checks on their own sign-in: see and end sessions, change the password, prove it is them again. */
@Controller('me')
@UseGuards(ClientGuard, SessionGuard, RateLimitGuard)
export class MeSessionsController {
  private readonly sessions: SessionsService;
  private readonly account: AccountService;
  private readonly config: Config;

  constructor(@Inject(SessionsService) sessions: SessionsService, @Inject(AccountService) account: AccountService, @Inject(CONFIG) config: Config) {
    this.sessions = sessions;
    this.account = account;
    this.config = config;
  }

  /** The hash of the token this request came with: the guard has already refused a missing or unknown one. */
  private currentHash(req: AuthedRequest): string {
    return hashToken(must(tokenFromCookieHeader(req.headers.cookie, cookieName(this.config.cookieSecure))));
  }

  private caller(req: AuthedRequest): Caller { return { userId: req.me.user.id, sessionId: req.sessionId, ip: address(req) }; }

  @Get('sessions')
  async list(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    return this.sessions.list(req.me.user.id, this.currentHash(req));
  }

  /** Ending the session this request came with is allowed, and signs the browser out like log-out does. */
  @Delete('sessions/:id')
  @HttpCode(204)
  async end(@Param('id') id: string, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    await this.sessions.revoke(req.me.user.id, id, address(req));
    if (id.toLowerCase() === req.sessionId) res.append('Set-Cookie', clearedCookie(this.config.cookieSecure));
  }

  @Post('sessions/revoke-others')
  @HttpCode(200)
  async endOthers(@Req() req: AuthedRequest) {
    return { ended: await this.sessions.revokeOthers(req.me.user.id, this.currentHash(req), address(req)) };
  }

  @Post('password')
  @HttpCode(204)
  async changePassword(@Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parse(changePasswordSchema, body);
    await this.account.changePassword(this.caller(req), input.currentPassword, input.newPassword);
  }

  /** 204 once it is proven; 200 `{ method: 'google' }` for an account with nothing to type. */
  @Post('reauth')
  async reauth(@Body() body: unknown, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const outcome = await this.account.reauth(this.caller(req), parse(reauthSchema, body));
    res.status(outcome === 'ok' ? 204 : 200);
    return outcome === 'ok' ? undefined : { method: 'google' };
  }
}
