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
import { ipHint } from './ipHint';
import { hashToken, newToken, sessionSeconds } from './session';

export interface PublicUser { id: string; email: string; name: string }
/** `hideSprints`: the person is in the organisation only through spaces whose owner switched sprints off for them. */
export interface Membership { orgId: string; orgName: string; role: string; hideSprints: boolean }
export interface SignedIn { token: string; maxAgeSeconds: number; user: PublicUser; organisations: Membership[] }
export interface Me { user: PublicUser & { emailVerified: boolean }; organisations: Membership[] }
/** A session's new token, to be sent as a fresh cookie that lasts only as long as the session itself still has. */
export interface Rotated { token: string; maxAgeSeconds: number }
export interface Authenticated { me: Me; sessionId: string; rotated?: Rotated }
/** What a new session needs besides its token. The browser and the address are kept only as a short label and a coarse hint (see ipHint.ts). */
export interface NewSession { remember: boolean; maxAgeSeconds: number; userAgent?: string | undefined; ip?: string | undefined }

/** How long the token a session had before it was replaced still works, so requests already in flight (and an event stream reconnecting) are not refused. */
const ROTATION_GRACE_SECONDS = 30;

interface SessionRow { sid: string; user_id: string; email: string; name: string; emailVerified: boolean; remember: boolean; is_current: boolean; idle: boolean; rotate_due: boolean; remaining: number }
/** How a session is found: by the token in the cookie (current, or the previous one inside the grace) or by its id (the event stream, which holds no token). */
const BY_TOKEN = { match: `(s.token_hash = $1 OR (s.previous_token_hash = $1 AND s.rotated_at > now() - make_interval(secs => ${ROTATION_GRACE_SECONDS})))`, current: 's.token_hash = $1' };
const BY_ID = { match: 's.id = $1', current: 'false' };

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
  async signup(input: SignupInput, ip: string, userAgent?: string): Promise<SignedIn> {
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
        await this.createSession(tx, user.id, token, { remember: input.remember ?? false, maxAgeSeconds, userAgent, ip });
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
  async login(input: LoginInput, ip: string, userAgent?: string): Promise<SignedIn | { challenge: string }> {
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
    return this.openSession(user, remember, ip, userAgent);
  }

  /** The second step: the app's code, or a recovery code, for the challenge the password step gave. */
  async loginTwoStep(challenge: string, code: string, ip: string, userAgent?: string): Promise<SignedIn> {
    const who = await this.twoStep.answer(challenge, code, ip);
    const found = await this.db.query<PublicUser>('SELECT id, email, name FROM users WHERE id = $1', [who.userId]);
    return this.openSession(found.rows[0], who.remember, ip, userAgent);
  }

  private async openSession(user: PublicUser, remember: boolean, ip: string, userAgent: string | undefined): Promise<SignedIn> {
    const token = newToken();
    const maxAgeSeconds = sessionSeconds(remember, this.config.sessionHours, this.config.rememberDays);
    const organisations = await this.db.transaction(async tx => {
      await this.createSession(tx, user.id, token, { remember, maxAgeSeconds, userAgent, ip });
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

  /** Who the session belongs to, or null for a missing, unknown, expired or idle session. Never replaces the token: use `authenticate` where a cookie can be sent back. */
  async me(token: string | undefined): Promise<Me | null> {
    return (await this.authenticate(token, false))?.me ?? null;
  }

  /**
   * Who the session belongs to, like `me`, and the session's id. When the token is older than the rotation time it is replaced
   * (`rotated`: send it as the new cookie); the old one keeps working for a few seconds. A session left alone too long is ended.
   */
  async authenticate(token: string | undefined, rotate = true): Promise<Authenticated | null> {
    if (!token) return null;
    const hash = hashToken(token);
    const row = await this.load(BY_TOKEN, hash);
    if (!row) return null;
    if (row.idle) { await this.endIdle(row); return null; }
    const rotated = rotate && row.is_current && row.rotate_due ? await this.rotate(hash, row.remaining) : undefined;
    if (!rotated) await this.db.query("UPDATE sessions SET last_seen_at = now() WHERE id = $1 AND last_seen_at < now() - interval '1 minute'", [row.sid]);
    return { me: await this.meOf(row), sessionId: row.sid, ...(rotated ? { rotated } : {}) };
  }

  /** Who a session belongs to, found by its id, for a long-lived stream that checks again for each note. Null once the session is gone, expired or idle. */
  async meOfSession(sessionId: string): Promise<Me | null> {
    const row = await this.load(BY_ID, sessionId);
    return row && !row.idle ? this.meOf(row) : null;
  }

  private async load(by: typeof BY_TOKEN, key: string): Promise<SessionRow | undefined> {
    const found = await this.db.query<SessionRow>(
      `SELECT s.id AS sid, u.id AS user_id, u.email, u.name, u.email_verified AS "emailVerified", s.remember, ${by.current} AS is_current,
              s.last_seen_at < now() - CASE WHEN s.remember THEN make_interval(days => $3) ELSE make_interval(mins => $2) END AS idle,
              s.rotated_at < now() - make_interval(mins => $4) AS rotate_due,
              floor(extract(epoch FROM s.expires_at - now()))::int AS remaining
         FROM sessions s JOIN users u ON u.id = s.user_id WHERE ${by.match} AND s.expires_at > now()`,
      [key, this.config.sessionIdleMinutes, this.config.rememberIdleDays, this.config.sessionRotateMinutes]);
    return found.rows[0];
  }

  private async meOf(row: SessionRow): Promise<Me> {
    return { user: { id: row.user_id, email: row.email, name: row.name, emailVerified: row.emailVerified }, organisations: await this.memberships(this.db, row.user_id) };
  }

  /** One UPDATE that only the first of several parallel requests wins, so the token changes once; expires_at is untouched, so rotating never extends a session. */
  private async rotate(oldHash: string, remainingSeconds: number): Promise<Rotated | undefined> {
    const token = newToken();
    const done = await this.db.query(
      'UPDATE sessions SET token_hash = $2, previous_token_hash = $1, rotated_at = now(), last_seen_at = now() WHERE token_hash = $1 AND rotated_at < now() - make_interval(mins => $3)',
      [oldHash, hashToken(token), this.config.sessionRotateMinutes]);
    if (done.rowCount !== 1) return undefined;
    this.metrics.inc('auth_session_rotations_total');
    return { token, maxAgeSeconds: Math.max(1, remainingSeconds) };
  }

  private async endIdle(row: SessionRow): Promise<void> {
    const ended = await this.db.transaction(async tx => {
      const gone = await tx.query('DELETE FROM sessions WHERE id = $1', [row.sid]);
      if (gone.rowCount === 1) await this.audit.record({ actor: row.user_id, action: 'session.idle_expired', outcome: 'ok', detail: { remember: row.remember } }, tx);
      return gone.rowCount === 1;
    });
    if (ended) this.metrics.inc('auth_session_idle_expired_total');
  }

  /**
   * Starts a session for a person: only a hash of the token is stored. Used by every way of signing in. Past the limit of sessions
   * per person (MAX_SESSIONS_PER_USER) the least recently used ones are ended, in the same transaction, in one statement.
   */
  async createSession(tx: PoolClient, userId: string, token: string, session: NewSession): Promise<void> {
    const hash = hashToken(token);
    await tx.query('INSERT INTO sessions (user_id, token_hash, remember, expires_at, user_agent, ip_hint) VALUES ($1, $2, $3, now() + make_interval(secs => $4), $5, $6)',
      [userId, hash, session.remember, session.maxAgeSeconds, session.userAgent?.replace(/\p{Cc}/gu, '').slice(0, 200) ?? null, ipHint(session.ip)]);
    await tx.query('DELETE FROM sessions WHERE id IN (SELECT id FROM sessions WHERE user_id = $1 AND token_hash <> $2 ORDER BY last_seen_at DESC, created_at DESC OFFSET $3)',
      [userId, hash, this.config.maxSessionsPerUser - 1]);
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
