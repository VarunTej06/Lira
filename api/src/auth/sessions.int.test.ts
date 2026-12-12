import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN_URL, ORIGIN, type Reply, type RealDb, startRealDb } from '../testing/realDb';
import { must } from '../common/must';
import { hashToken } from './session';
import { SessionsService } from './sessions.service';

const PASSWORD = 'a-long-enough-password';
const CHROME_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const COOKIE = '__Host-lira_session';

const tokenIn = (cookie: string | undefined): string => /lira_session=([^;]*)/.exec(cookie ?? '')?.[1] ?? '';
const withToken = (token: string, name = COOKIE) => ({ Cookie: `${name}=${token}` });

describe.skipIf(!ADMIN_URL)('session hardening on a real database', () => {
  let db: RealDb;
  let sessions: SessionsService;
  let n = 0;
  const email = () => `person${++n}@example.com`;

  beforeAll(async () => {
    db = await startRealDb({ env: { MAX_SESSIONS_PER_USER: '3' } });
    sessions = db.app.get(SessionsService, { strict: false });
  });
  afterAll(async () => { await db.stop(); });

  /** A person with one session; `token` is what their browser holds. */
  const person = async () => {
    const e = email();
    const made = await db.signUp(e); // also forgets the per-address sign-up count, which the tests would otherwise fill
    return { email: e, token: tokenIn(made.session.Cookie), orgId: made.orgId, userId: made.userId };
  };
  const login = (e: string, headers: Record<string, string> = {}, remember = false): Promise<Reply> => db.call('POST', '/api/auth/login', { email: e, password: PASSWORD, remember }, headers);
  const me = (token: string): Promise<Reply> => db.call('GET', '/api/me', undefined, withToken(token));
  const age = (token: string, column: string, interval: string) => db.admin.query(`UPDATE sessions SET ${column} = now() - $2::interval WHERE token_hash = $1`, [hashToken(token), interval]);
  const row = async (token: string) => (await db.rows<{ expires_at: Date; previous_token_hash: string | null; token_hash: string; user_agent: string | null; ip_hint: string | null }>('SELECT * FROM sessions WHERE token_hash = $1 OR previous_token_hash = $1', [hashToken(token)]))[0];

  it('names the cookie with __Host- when Secure, with Path=/ and no Domain', async () => {
    const r = await db.call('POST', '/api/auth/signup', { name: 'Test Person', email: email(), password: PASSWORD });
    const p = { token: tokenIn(r.cookie) };
    expect(r.cookie).toMatch(/^__Host-lira_session=[A-Za-z0-9_-]{43}; Max-Age=43200; Path=\/; HttpOnly; SameSite=Lax; Secure$/);
    expect(r.cookie).not.toMatch(/Domain/i);
    expect((await me(p.token)).status).toBe(200);
    expect((await db.call('GET', '/api/me', undefined, withToken(p.token, 'lira_session'))).status).toBe(401);
  });

  it('uses the plain name when cookies are not Secure (local runs), and does not take the __Host- one', async () => {
    const local = await startRealDb({ env: { COOKIE_SECURE: 'false' } });
    try {
      const r = await local.call('POST', '/api/auth/signup', { name: 'Local Person', email: 'local@example.com', password: PASSWORD });
      expect(r.cookie).toMatch(/^lira_session=[A-Za-z0-9_-]{43}; Max-Age=43200; Path=\/; HttpOnly; SameSite=Lax$/);
      expect((await local.call('GET', '/api/me', undefined, withToken(tokenIn(r.cookie), 'lira_session'))).status).toBe(200);
      expect((await local.call('GET', '/api/me', undefined, withToken(tokenIn(r.cookie), COOKIE))).status).toBe(401);
    } finally { await local.stop(); }
  });

  describe('idle and absolute expiry', () => {
    it('ends a normal session left alone for 30 minutes, deletes it, and says so in the audit log', async () => {
      const p = await person();
      await age(p.token, 'last_seen_at', '29 minutes');
      expect((await me(p.token)).status).toBe(200);
      await age(p.token, 'last_seen_at', '31 minutes');
      expect((await me(p.token)).status).toBe(401);
      expect(await db.rows('SELECT 1 FROM sessions WHERE user_id = $1', [p.userId])).toHaveLength(0);
      expect(await db.rows("SELECT outcome, detail FROM audit_log WHERE actor = $1 AND action = 'session.idle_expired'", [p.userId])).toEqual([{ outcome: 'ok', detail: { remember: false } }]);
    });

    it('lets a remember-me session rest for 3 days, not 30 minutes, and ends it after that', async () => {
      const p = await person();
      const r = await login(p.email, {}, true);
      const token = tokenIn(r.cookie);
      expect(r.cookie).toMatch(/Max-Age=604800/);
      await age(token, 'last_seen_at', '2 days');
      expect((await me(token)).status).toBe(200);
      await age(token, 'last_seen_at', '4 days');
      expect((await me(token)).status).toBe(401);
      expect(await db.rows('SELECT 1 FROM sessions WHERE token_hash = $1', [hashToken(token)])).toHaveLength(0);
    });

    it('error: an expired session is refused however recently it was used', async () => {
      const p = await person();
      await db.admin.query("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE token_hash = $1", [hashToken(p.token)]);
      expect((await me(p.token)).status).toBe(401);
    });

    it('counts a request as use: a session used every few minutes never goes idle', async () => {
      const p = await person();
      await age(p.token, 'last_seen_at', '20 minutes');
      expect((await me(p.token)).status).toBe(200);
      expect((await db.rows<{ fresh: boolean }>('SELECT last_seen_at > now() - interval \'1 minute\' AS fresh FROM sessions WHERE user_id = $1', [p.userId]))[0].fresh).toBe(true);
    });
  });

  describe('token rotation', () => {
    it('replaces an old token, sends the new cookie with the remaining lifetime, and never extends the session', async () => {
      const p = await person();
      const before = await row(p.token);
      expect((await me(p.token)).cookie).toBeUndefined(); // young: nothing to replace
      await age(p.token, 'rotated_at', '16 minutes');
      await db.admin.query("UPDATE sessions SET expires_at = now() + interval '1 hour' WHERE token_hash = $1", [hashToken(p.token)]);
      const expiry = (await row(p.token)).expires_at;
      const r = await me(p.token);
      expect(r.status).toBe(200);
      expect(r.cookie).toMatch(/^__Host-lira_session=[A-Za-z0-9_-]{43}; Max-Age=(3[0-6]\d\d|[12]\d\d\d); Path=\/; HttpOnly; SameSite=Lax; Secure$/);
      const next = tokenIn(r.cookie);
      expect(next).not.toBe(p.token);
      const after = await row(next);
      expect(after.expires_at.getTime()).toBe(expiry.getTime());
      expect(after.token_hash).toBe(hashToken(next));
      expect(after.previous_token_hash).toBe(hashToken(p.token));
      expect(after.token_hash).not.toBe(before.token_hash);
      expect((await me(next)).status).toBe(200);
      expect((await me(next)).cookie).toBeUndefined(); // just replaced
    });

    it('keeps the old token working for 30 seconds, then refuses it', async () => {
      const p = await person();
      await age(p.token, 'rotated_at', '16 minutes');
      const next = tokenIn((await me(p.token)).cookie);
      expect((await me(p.token)).status).toBe(200);
      expect((await me(p.token)).cookie).toBeUndefined(); // the old token never starts another replacement
      await age(next, 'rotated_at', '31 seconds');
      expect((await me(p.token)).status).toBe(401);
      expect((await me(next)).status).toBe(200);
    });

    it('rotates once when several requests arrive together, and every one of them is answered', async () => {
      const p = await person();
      await age(p.token, 'rotated_at', '16 minutes');
      const replies = await Promise.all(Array.from({ length: 6 }, () => me(p.token)));
      expect(replies.map(r => r.status)).toEqual(Array(6).fill(200));
      const fresh = replies.filter(r => r.cookie);
      expect(fresh).toHaveLength(1);
      expect((await me(tokenIn(must(fresh[0].cookie)))).status).toBe(200);
      expect(await db.rows('SELECT 1 FROM sessions WHERE user_id = $1', [p.userId])).toHaveLength(1);
    });

    it('also rotates on routes behind the session guard, not only on /api/me', async () => {
      const p = await person();
      await age(p.token, 'rotated_at', '16 minutes');
      const r = await db.call('GET', `/api/orgs/${p.orgId}/spaces`, undefined, withToken(p.token));
      expect(r.status).toBe(200);
      expect(r.cookie).toMatch(/^__Host-lira_session=/);
      expect((await me(tokenIn(r.cookie))).status).toBe(200);
    });

    it('error: a token that never was a session is not rotated into one', async () => {
      const r = await me('A'.repeat(43));
      expect(r.status).toBe(401);
      expect(r.cookie).toBeUndefined();
    });
  });

  describe('limit per person and device info', () => {
    it('keeps at most 3 sessions per person, ending the least recently used first', async () => {
      const p = await person();
      const tokens = [p.token];
      for (let i = 0; i < 4; i++) tokens.push(tokenIn((await login(p.email)).cookie));
      expect(await db.rows('SELECT 1 FROM sessions WHERE user_id = $1', [p.userId])).toHaveLength(3);
      expect((await me(tokens[0])).status).toBe(401);
      expect((await me(tokens[1])).status).toBe(401);
      for (const t of tokens.slice(2)) expect((await me(t)).status).toBe(200);
    });

    it('does not touch another person\'s sessions when it trims one person\'s', async () => {
      const other = await person();
      const p = await person();
      for (let i = 0; i < 4; i++) await login(p.email);
      expect((await me(other.token)).status).toBe(200);
    });

    it('stores a short label source and a coarse address, never the whole address, and cuts a very long User-Agent', async () => {
      const p = await person();
      const r = await login(p.email, { 'User-Agent': CHROME_WIN });
      const stored = await row(tokenIn(r.cookie));
      expect(stored.user_agent).toBe(CHROME_WIN);
      expect(stored.ip_hint).toBe('127.0.0.0');
      const long = await login(p.email, { 'User-Agent': `Chrome/1 ${'x'.repeat(400)}` });
      expect(must((await row(tokenIn(long.cookie))).user_agent)).toHaveLength(200);
    });
  });

  describe('SessionsService', () => {
    it('lists the person\'s sessions, most recently used first, marking the current one', async () => {
      const p = await person();
      const second = await login(p.email, { 'User-Agent': CHROME_WIN }, true);
      const list = await sessions.list(p.userId, hashToken(tokenIn(second.cookie)));
      expect(list).toHaveLength(2);
      expect(list[0]).toMatchObject({ current: true, device: 'Chrome on Windows', ipHint: '127.0.0.0', remember: true });
      expect(list[1]).toMatchObject({ current: false, device: 'Unknown device', remember: false });
      expect(list.every(s => /^[0-9a-f-]{36}$/.test(s.id) && !Number.isNaN(Date.parse(s.createdAt)) && !Number.isNaN(Date.parse(s.lastSeenAt)))).toBe(true);
      expect(JSON.stringify(list)).not.toContain(tokenIn(second.cookie));
    });

    it('ends one of the person\'s own sessions and records it', async () => {
      const p = await person();
      const second = await login(p.email);
      const target = (await sessions.list(p.userId, hashToken(p.token))).find(s => !s.current);
      await sessions.revoke(p.userId, must(target).id, '203.0.113.9');
      expect((await me(tokenIn(second.cookie))).status).toBe(401);
      expect((await me(p.token)).status).toBe(200);
      expect(await db.rows("SELECT outcome FROM audit_log WHERE actor = $1 AND action = 'session.revoke'", [p.userId])).toEqual([{ outcome: 'ok' }]);
    });

    it('error: ending someone else\'s session, or one that does not exist, is "not found" and deletes nothing', async () => {
      const mine = await person();
      const theirs = await person();
      const theirId = must((await sessions.list(theirs.userId, hashToken(theirs.token)))[0]).id;
      await expect(sessions.revoke(mine.userId, theirId, '203.0.113.9')).rejects.toBeInstanceOf(NotFoundException);
      await expect(sessions.revoke(mine.userId, randomUUID(), '203.0.113.9')).rejects.toBeInstanceOf(NotFoundException);
      await expect(sessions.revoke(mine.userId, "x'; DROP TABLE sessions; --", '203.0.113.9')).rejects.toBeInstanceOf(NotFoundException);
      expect((await me(theirs.token)).status).toBe(200);
      expect(await db.rows("SELECT 1 FROM audit_log WHERE action = 'session.revoke' AND actor = ANY($1)", [[mine.userId, theirs.userId]])).toHaveLength(0);
    });

    it('ends all the others and keeps the current one, counting them in the audit log', async () => {
      const p = await person();
      const second = await login(p.email);
      const third = await login(p.email);
      const stranger = await person();
      const count = await sessions.revokeOthers(p.userId, hashToken(tokenIn(third.cookie)), '203.0.113.9');
      expect(count).toBe(2);
      expect((await me(tokenIn(third.cookie))).status).toBe(200);
      expect((await me(p.token)).status).toBe(401);
      expect((await me(tokenIn(second.cookie))).status).toBe(401);
      expect((await me(stranger.token)).status).toBe(200);
      expect(await db.rows("SELECT detail FROM audit_log WHERE actor = $1 AND action = 'session.revoke_others'", [p.userId])).toEqual([{ detail: { count: 2 } }]);
    });

    it('keeps the current session even when the caller still holds the token from before its last replacement', async () => {
      const p = await person();
      await age(p.token, 'rotated_at', '16 minutes');
      const next = tokenIn((await me(p.token)).cookie);
      expect(await sessions.revokeOthers(p.userId, hashToken(p.token), '203.0.113.9')).toBe(0);
      expect((await me(next)).status).toBe(200);
    });

    it('endAll ends every session of the person inside the caller\'s transaction, and no one else\'s', async () => {
      const p = await person();
      await login(p.email);
      const stranger = await person();
      const ended = await db.app.get(SessionsService, { strict: false }).endAll(db.admin, p.userId);
      expect(ended).toBe(2);
      expect((await me(p.token)).status).toBe(401);
      expect((await me(stranger.token)).status).toBe(200);
    });
  });

  it('refuses a request that carries only an Origin header and a made-up cookie name', async () => {
    const p = await person();
    const r = await db.call('GET', '/api/me', undefined, { Cookie: `__Secure-lira_session=${p.token}`, Origin: ORIGIN });
    expect(r.status).toBe(401);
  });
});
