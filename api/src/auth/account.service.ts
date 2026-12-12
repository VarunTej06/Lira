import { BadRequestException, HttpException, HttpStatus, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { DbService, type Queryable } from '../db/db.service';
import { MetricsService } from '../observability/metrics.service';
import { BreachService } from './breach.service';
import { hashPassword, spendCheckTime, verifyPassword } from './password';
import { WINDOW_MINUTES, attemptKey, isLocked } from './rate-limit';
import { TwoStepService } from './two-step.service';

export interface Caller { userId: string; sessionId: string; ip: string }

const WRONG_PASSWORD = 'That is not your current password.';
const WRONG_PROOF = 'That is not correct.';

/**
 * What a signed-in person does to their own sign-in: change the password, and prove again that it is them (which the sensitive
 * actions ask for, see reauth.guard.ts). Wrong proofs count per account and per address in the same table as wrong passwords at log-in.
 */
@Injectable()
export class AccountService {
  private readonly db: DbService;
  private readonly audit: AuditService;
  private readonly metrics: MetricsService;
  private readonly breach: BreachService;
  private readonly twoStep: TwoStepService;

  constructor(@Inject(DbService) db: DbService, @Inject(AuditService) audit: AuditService, @Inject(MetricsService) metrics: MetricsService, @Inject(BreachService) breach: BreachService, @Inject(TwoStepService) twoStep: TwoStepService) {
    this.db = db;
    this.audit = audit;
    this.metrics = metrics;
    this.breach = breach;
    this.twoStep = twoStep;
  }

  /** Needs the current password. The new one follows the reset rules; every other session of the person ends and this one stays. */
  async changePassword(who: Caller, currentPassword: string, newPassword: string): Promise<void> {
    const keys = this.keys(who);
    await this.refuseWhenLocked('auth_password_change_total', 'auth.password_change', who, keys);
    const hash = (await this.db.query<{ password_hash: string | null }>('SELECT password_hash FROM users WHERE id = $1', [who.userId])).rows[0]?.password_hash;
    if (!hash) {
      await spendCheckTime(currentPassword);
      await this.deny('auth_password_change_total', 'auth.password_change', who, 'no_password');
      throw new BadRequestException({ code: 'no_password', message: 'This account signs in with Google and has no password to change.' });
    }
    if (!(await verifyPassword(hash, currentPassword))) {
      await this.fail('auth_password_change_total', 'auth.password_change', who, keys, 'wrong_password');
      throw new UnauthorizedException({ code: 'wrong_password', message: WRONG_PASSWORD, fields: { currentPassword: WRONG_PASSWORD } });
    }
    if (newPassword === currentPassword) {
      await this.deny('auth_password_change_total', 'auth.password_change', who, 'same_password');
      throw new BadRequestException({ code: 'invalid_input', message: 'Choose a password you have not used here.', fields: { newPassword: 'Choose a password different from the current one.' } });
    }
    const [, next] = await Promise.all([this.breach.require(newPassword, 'newPassword'), hashPassword(newPassword)]);
    await this.db.transaction(async tx => {
      await tx.query('UPDATE users SET password_hash = $2 WHERE id = $1', [who.userId, next]);
      const gone = await tx.query('DELETE FROM sessions WHERE user_id = $1 AND id <> $2', [who.userId, who.sessionId]);
      await this.audit.record({ actor: who.userId, action: 'auth.password_change', outcome: 'ok', sourceIp: who.ip, detail: { endedSessions: gone.rowCount ?? 0 } }, tx);
    });
    this.metrics.inc('auth_password_change_total', { outcome: 'ok' });
  }

  /**
   * Checks the password, or the code when two-step is on (the password alone is not enough then), and notes the time on this session.
   * Returns 'google' when the account has neither, so there is nothing to type: only signing in again proves it.
   */
  async reauth(who: Caller, proof: { password?: string | undefined; code?: string | undefined }): Promise<'ok' | 'google'> {
    const keys = this.keys(who);
    await this.refuseWhenLocked('auth_reauth_total', 'auth.reauth', who, keys);
    const hash = (await this.db.query<{ password_hash: string | null }>('SELECT password_hash FROM users WHERE id = $1', [who.userId])).rows[0]?.password_hash;
    const twoStep = (await this.twoStep.status(who.userId)).enabled;
    if (!hash && !twoStep) { this.metrics.inc('auth_reauth_total', { outcome: 'google' }); return 'google'; }
    const proved = await this.db.transaction(async tx => {
      if (!(await this.proves(tx, who.userId, hash, twoStep, proof))) return false;
      await tx.query('UPDATE sessions SET reauth_at = now() WHERE id = $1 AND user_id = $2', [who.sessionId, who.userId]);
      await this.audit.record({ actor: who.userId, action: 'auth.reauth', outcome: 'ok', sourceIp: who.ip, detail: { method: twoStep ? 'code' : 'password' } }, tx);
      return true;
    });
    if (!proved) {
      await this.fail('auth_reauth_total', 'auth.reauth', who, keys, 'wrong_proof');
      throw new UnauthorizedException({ code: 'wrong_proof', message: twoStep ? 'That code is not correct. Use the newest code from your app, or a recovery code.' : WRONG_PROOF });
    }
    this.metrics.inc('auth_reauth_total', { outcome: 'ok' });
    return 'ok';
  }

  /** With two-step on only a code counts; otherwise only the password. The one that is not asked for is never looked at. */
  private async proves(tx: Queryable, userId: string, hash: string | null | undefined, twoStep: boolean, proof: { password?: string | undefined; code?: string | undefined }): Promise<boolean> {
    if (twoStep) return proof.code !== undefined && this.twoStep.accept(tx, userId, proof.code);
    return hash && proof.password !== undefined ? verifyPassword(hash, proof.password) : false;
  }

  private keys(who: Caller): { account: string; address: string } {
    return { account: attemptKey('proof', who.userId), address: attemptKey('address', who.ip) };
  }

  /** Five wrong proofs for one account (or twenty from one address) in fifteen minutes pause both routes. */
  private async refuseWhenLocked(metric: string, action: string, who: Caller, keys: { account: string; address: string }): Promise<void> {
    const counts = await this.db.query<{ key_hash: string; n: string }>(
      `SELECT key_hash, count(*) AS n FROM login_attempts WHERE key_hash = ANY($1) AND ok = false AND at > now() - make_interval(mins => $2) GROUP BY key_hash`,
      [[keys.account, keys.address], WINDOW_MINUTES]);
    const count = (key: string) => Number(counts.rows.find(r => r.key_hash === key)?.n ?? 0);
    if (!isLocked(count(keys.account), count(keys.address))) return;
    await this.deny(metric, action, who, 'locked');
    throw new HttpException({ code: 'locked', message: 'Too many wrong attempts. Wait a few minutes and try again.' }, HttpStatus.TOO_MANY_REQUESTS);
  }

  private async fail(metric: string, action: string, who: Caller, keys: { account: string; address: string }, reason: string): Promise<void> {
    await this.db.query('INSERT INTO login_attempts (key_hash, ok) VALUES ($1, false), ($2, false)', [keys.account, keys.address]);
    await this.deny(metric, action, who, reason);
  }

  private async deny(metric: string, action: string, who: Caller, reason: string): Promise<void> {
    this.metrics.inc(metric, { outcome: reason });
    await this.audit.record({ actor: who.userId, action, outcome: 'denied', sourceIp: who.ip, detail: { reason } });
  }
}
