import { type CanActivate, type ExecutionContext, ForbiddenException, Inject, Injectable, UseGuards, applyDecorators } from '@nestjs/common';
import { CONFIG, type Config } from '../config';
import { DbService } from '../db/db.service';
import type { AuthedRequest } from './session.guard';

/**
 * Lets a sensitive action through only when the person's session was created, or re-checked with POST /api/me/reauth, in the last
 * REAUTH_MINUTES. A fresh sign-in is itself a proof, which is how an account with only Google passes. Needs SessionGuard to have run first.
 */
@Injectable()
export class ReauthGuard implements CanActivate {
  private readonly db: DbService;
  private readonly config: Config;

  constructor(@Inject(DbService) db: DbService, @Inject(CONFIG) config: Config) {
    this.db = db;
    this.config = config;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const found = await this.db.query<{ recent: boolean }>(
      `SELECT COALESCE(created_at > now() - make_interval(mins => $3) OR reauth_at > now() - make_interval(mins => $3), false) AS recent
         FROM sessions WHERE id = $1 AND user_id = $2`, [req.sessionId, req.me.user.id, this.config.reauthMinutes]);
    if (!found.rows[0]?.recent) throw new ForbiddenException({ code: 'reauth_required', message: 'Please confirm it is you.' });
    return true;
  }
}

/** Put on a route that already has SessionGuard at class level: `@RequireReauth()`. Method guards run after the class's, so the session is known. */
export const RequireReauth = () => applyDecorators(UseGuards(ReauthGuard));
