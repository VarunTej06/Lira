import { ConflictException, HttpException, HttpStatus, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { AuditService } from '../audit/audit.service';
import { CONFIG, type Config } from '../config';
import { DbService, type Queryable } from '../db/db.service';
import { MetricsService } from '../observability/metrics.service';
import { hashPassword, spendCheckTime, verifyPassword } from './password';
import { BreachService } from './breach.service';
import { RecoveryService } from './recovery.service';
import { TwoStepService } from './two-step.service';
import { SIGNUP_ADDRESS_LIMIT, WINDOW_MINUTES, attemptKey, isLocked } from './rate-limit';
import type { LoginInput, SignupInput } from './schemas';
import { hashToken, newToken, sessionSeconds } from './session';

export interface PublicUser { id: string; email: string; name: string }
/** `hideSprints`: the person is in the organisation only through spaces whose owner switched sprints off for them. */
export interface Membership { orgId: string; orgName: string; role: string; hideSprints: boolean }
export interface SignedIn { token: string; maxAgeSeconds: number; user: PublicUser; organisations: Membership[] }
export interface Me { user: PublicUser & { emailVerified: boolean }; organisations: Membership[] }

const WRONG_LOGIN = 'The email or password is not correct.';
const UNIQUE_VIOLATION = '23505';

@Injectable()
export class AuthService {
  private readonly db: DbService;
  private readonly audit: AuditService;
  private readonly metrics: MetricsService;
  private readonly config: Config;
  private readonly recovery: RecoveryService;
  private readonly breach: BreachService;
  private readonly twoStep: TwoStepService;

  constructor(@Inject(DbService) db: DbService, @Inject(AuditService) audit: AuditService, @Inject(MetricsService) metrics: MetricsService, @Inject(CONFIG) config: Config, @Inject(RecoveryService) recovery: RecoveryService, @Inject(BreachService) breach: BreachService, @Inject(TwoStepService) twoStep: TwoStepService) {
    this.db = db;
    this.audit = audit;
    this.metrics = metrics;
    this.config = config;
    this.recovery = recovery;
    this.breach = breach;
    this.twoStep = twoStep;
  }

  /** Creates the account, an organisation of one with the person as its owner, and a first session. */
  async signup(input: SignupInput, ip: string): Promise<SignedIn> {
    await this.limitSignups(ip);
    const [, passwordHash] = await Promise.all([this.breach.require(input.password), hashPassword(input.password)]);
    const token = newToken();
    const maxAgeSeconds = sessionSeconds(input.remember ?? false, this.config.sessionHours, this.config.rememberDays);
    try {
      const signedIn = await this.db.transaction(async tx => {
        // One round trip: the organisation, the person and the owner membership are created all together or not at all.
        const created = await tx.query<PublicUser & { org_id: string }>(
          `WITH org AS (INSERT INTO organisations (name) VALUES ($1) RETURNING id),
                usr AS (INSERT INTO users (email, name, password_hash) VALUES ($2, $3, $4) RETURNING id, email, name),
                mem AS (INSERT INTO memberships (org_id, user_id, role) SELECT org.id, usr.id, 'owner' FROM org, usr)
           SELECT usr.id, usr.email, usr.name, org.id AS org_id FROM org, usr`,
          [`${input.name}'s space`, input.email, input.name, passwordHash]);
        const { org_id: orgId, ...user } = created.rows[0];
        await this.createSession(tx, user.id, token, input.remember ?? false, maxAgeSeconds);
        await this.audit.record({ actor: user.id, orgId, action: 'auth.signup', outcome: 'ok', sourceIp: ip }, tx);
        return { user, organisations: [{ orgId, orgName: `${input.name}'s space`, role: 'owner', hideSprints: false }] };
      });
      this.metrics.inc('auth_signup_total', { outcome: 'ok' });
      await this.recovery.sendVerification(signedIn.user);
      return { token, maxAgeSeconds, ...signedIn };
    } catch (error) {
      if ((error as { code?: string }).code === UNIQUE_VIOLATION) {
        this.metrics.inc('auth_signup_total', { outcome: 'duplicate' });
        await this.audit.record({ action: 'auth.signup', outcome: 'denied', sourceIp: ip, detail: { reason: 'duplicate_email' } });
        throw new ConflictException('An account with this email already exists.');
      }
      throw error;
    }
  }

  /** A session, or when the person has two-step sign-in on, a challenge to answer with a code first. */
  async login(input: LoginInput, ip: string): Promise<SignedIn | { challenge: string }> {
    const emailKey = attemptKey('email', input.email);
    const addressKey = attemptKey('address', ip);
    if (await this.locked(emailKey, addressKey)) {
      this.metrics.inc('auth_login_total', { outcome: 'locked' });
      await this.audit.record({ action: 'auth.login', outcome: 'denied', sourceIp: ip, detail: { reason: 'locked' } });
      throw new HttpException('Too many wrong attempts. Wait a few minutes and try again.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const found = await this.db.query<{ id: string; email: string; name: string; password_hash: string | null }>(
      'SELECT id, email, name, password_hash FROM users WHERE lower(email) = $1', [input.email]);
    const user = found.rows[0];
    if (!user?.password_hash) await spendCheckTime(input.password); // no such account, or one that signs in with Google only: same answer, same time
    if (!user?.password_hash || !(await verifyPassword(user.password_hash, input.password))) {
      await this.recordAttempt(emailKey, addressKey, false);
      this.metrics.inc('auth_login_total', { outcome: 'wrong' });
      await this.audit.record({ actor: user?.id ?? null, action: 'auth.login', outcome: 'denied', sourceIp: ip, detail: { reason: 'wrong_credentials' } });
      throw new UnauthorizedException(WRONG_LOGIN);
    }
    const remember = input.remember ?? false;
    await this.recordAttempt(emailKey, addressKey, true);
    if ((await this.twoStep.status(user.id)).enabled) {
      this.metrics.inc('auth_login_total', { outcome: 'two_step' });
      return { challenge: await this.twoStep.challenge(user.id, remember) };
    }
    return this.openSession(user, remember, ip);
  }

  /** The second step: the app's code, or a recovery code, for the challenge the password step gave. */
  async loginTwoStep(challenge: string, code: string, ip: string): Promise<SignedIn> {
    const who = await this.twoStep.answer(challenge, code, ip);
    const found = await this.db.query<PublicUser>('SELECT id, email, name FROM users WHERE id = $1', [who.userId]);
    return this.openSession(found.rows[0], who.remember, ip);
  }

  private async openSession(user: PublicUser, remember: boolean, ip: string): Promise<SignedIn> {
    const token = newToken();
    const maxAgeSeconds = sessionSeconds(remember, this.config.sessionHours, this.config.rememberDays);
    const organisations = await this.db.transaction(async tx => {
      await this.createSession(tx, user.id, token, remember, maxAgeSeconds);
      await tx.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
      await this.audit.record({ actor: user.id, action: 'auth.login', outcome: 'ok', sourceIp: ip, detail: { remember } }, tx);
      return this.memberships(tx, user.id);
    });
    this.metrics.inc('auth_login_total', { outcome: 'ok' });
    return { token, maxAgeSeconds, user: { id: user.id, email: user.email, name: user.name }, organisations };
  }

  async logout(token: string | undefined, ip: string): Promise<void> {
    if (!token) return;
    const gone = await this.db.query<{ user_id: string }>('DELETE FROM sessions WHERE token_hash = $1 RETURNING user_id', [hashToken(token)]);
    if (gone.rows[0]) await this.audit.record({ actor: gone.rows[0].user_id, action: 'auth.logout', outcome: 'ok', sourceIp: ip });
  }

  /** Who the session belongs to, or null for a missing, unknown or expired session. */
  async me(token: string | undefined): Promise<Me | null> {
    if (!token) return null;
    const hash = hashToken(token);
    const found = await this.db.query<Me['user']>(
      'SELECT u.id, u.email, u.name, u.email_verified AS "emailVerified" FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()', [hash]);
    const user = found.rows[0];
    if (!user) return null;
    await this.db.query("UPDATE sessions SET last_seen_at = now() WHERE token_hash = $1 AND last_seen_at < now() - interval '1 minute'", [hash]);
    return { user, organisations: await this.memberships(this.db, user.id) };
  }

  /** Starts a session for a person: only a hash of the token is stored. Used by every way of signing in. */
  createSession(tx: PoolClient, userId: string, token: string, remember: boolean, maxAgeSeconds: number) {
    return tx.query('INSERT INTO sessions (user_id, token_hash, remember, expires_at) VALUES ($1, $2, $3, now() + make_interval(secs => $4))',
      [userId, hashToken(token), remember, maxAgeSeconds]);
  }

  private async memberships(at: Queryable, userId: string): Promise<Membership[]> {
    const rows = await at.query<{ org_id: string; name: string; role: string; hide_sprints: boolean }>(
      `SELECT org_id, name, role, hide_sprints FROM member_organisations WHERE user_id = $1 ORDER BY (role = 'owner') DESC, created_at`, [userId]); // their own workspace first, then the ones shared with them
    return rows.rows.map(r => ({ orgId: r.org_id, orgName: r.name, role: r.role, hideSprints: r.hide_sprints }));
  }

  private async locked(emailKey: string, addressKey: string): Promise<boolean> {
    const counts = await this.db.query<{ key_hash: string; n: string }>(
      `SELECT key_hash, count(*) AS n FROM login_attempts WHERE key_hash = ANY($1) AND ok = false AND at > now() - make_interval(mins => $2) GROUP BY key_hash`,
      [[emailKey, addressKey], WINDOW_MINUTES]);
    const count = (key: string) => Number(counts.rows.find(r => r.key_hash === key)?.n ?? 0);
    return isLocked(count(emailKey), count(addressKey));
  }

  /** Counts every sign-up from the address, kept or not, so a burst is refused before any password is hashed. */
  private async limitSignups(ip: string): Promise<void> {
    const key = attemptKey('signup', ip);
    const recent = await this.db.query<{ n: string }>('SELECT count(*) AS n FROM login_attempts WHERE key_hash = $1 AND at > now() - make_interval(mins => $2)', [key, WINDOW_MINUTES]);
    if (Number(recent.rows[0].n) >= SIGNUP_ADDRESS_LIMIT) {
      this.metrics.inc('auth_signup_total', { outcome: 'limited' });
      await this.audit.record({ action: 'auth.signup', outcome: 'denied', sourceIp: ip, detail: { reason: 'rate_limited' } });
      throw new HttpException('Too many new accounts from this network. Wait a few minutes and try again.', HttpStatus.TOO_MANY_REQUESTS);
    }
    await this.db.query('INSERT INTO login_attempts (key_hash, ok) VALUES ($1, false)', [key]);
  }

  private async recordAttempt(emailKey: string, addressKey: string, ok: boolean): Promise<void> {
    await this.db.query('INSERT INTO login_attempts (key_hash, ok) VALUES ($1, $3), ($2, $3)', [emailKey, addressKey, ok]);
    // Old rows are not needed once they are outside the window, so clear them as we go.
    await this.db.query("DELETE FROM login_attempts WHERE at < now() - interval '1 day'");
  }
}
