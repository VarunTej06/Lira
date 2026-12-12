import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_URL, startRealDb, type RealDb } from '../testing/realDb';
import { BREACHED, type BreachHttp } from './breach.service';
import { hashToken } from './session';

const PASSWORD = 'a-long-enough-password';
const NEW_PASSWORD = 'another-long-password-9';
const LEAKED = 'password-that-leaked';
const ending = createHash('sha1').update(LEAKED).digest('hex').toUpperCase();
const list: BreachHttp = async url => new Response(url.endsWith(ending.slice(0, 5)) ? `${ending.slice(5)}:9` : 'ABCDEF:1');

const tokenIn = (cookie: string | undefined): string => /lira_session=([^;]*)/.exec(cookie ?? '')?.[1] ?? '';
const header = (token: string) => ({ Cookie: `__Host-lira_session=${token}` });

describe.skipIf(!ADMIN_URL)('a person managing their own sessions and password, on a real database', () => {
  let db: RealDb;
  let n = 0;
  beforeAll(async () => { db = await startRealDb({ breachHttp: list, env: { BREACH_CHECK: 'true' } }); });
  afterAll(async () => { await db?.stop(); });
  // Wrong proofs are counted per address, and every test here comes from the same one.
  beforeEach(async () => { await db.admin.query('DELETE FROM login_attempts'); });

  /** A person with a first session, and `extra` more that they signed in to on other devices. */
  const person = async (extra = 0) => {
    const email = `acct${++n}@example.com`;
    const made = await db.signUp(email);
    const others: Record<string, string>[] = [];
    for (let i = 0; i < extra; i += 1) others.push(header(tokenIn((await db.call('POST', '/api/auth/login', { email, password: PASSWORD }, { 'User-Agent': 'Mozilla/5.0 Firefox/130.0' })).cookie)));
    return { ...made, email, others, token: made.session.Cookie.split('=')[1] };
  };
  const status = async (session: Record<string, string>) => (await db.call('GET', '/api/me', undefined, session)).status;
  const reauthAt = async (userId: string) => (await db.rows<{ reauth_at: Date | null }>('SELECT reauth_at FROM sessions WHERE user_id = $1 ORDER BY created_at LIMIT 1', [userId]))[0].reauth_at;
  const audit = (userId: string, action: string) => db.rows<{ outcome: string; detail: Record<string, unknown> }>('SELECT outcome, detail FROM audit_log WHERE actor = $1 AND action = $2 ORDER BY at', [userId, action]);

  describe('GET /api/me/sessions', () => {
    it('lists only the caller\'s sessions, marks the one asking, and gives exactly the fields the page shows', async () => {
      const p = await person(1);
      const other = await person();
      const r = await db.call('GET', '/api/me/sessions', undefined, p.session);
      expect(r.status).toBe(200);
      const rows = r.body as Record<string, unknown>[];
      expect(rows).toHaveLength(2);
      expect(rows.filter(s => s.current)).toHaveLength(1);
      expect(Object.keys(rows[0]).sort()).toEqual(['createdAt', 'current', 'device', 'id', 'ipHint', 'lastSeenAt', 'remember']);
      expect(rows.some(s => String(s.device).includes('Mozilla'))).toBe(false); // a short label, not the raw header
      const otherIds = (await db.rows<{ id: string }>('SELECT id FROM sessions WHERE user_id = $1', [other.userId])).map(s => s.id);
      expect(rows.map(s => s.id)).not.toContain(otherIds[0]);
    });

    it('error: refuses a call with no session, or with a made-up one', async () => {
      expect((await db.call('GET', '/api/me/sessions')).status).toBe(401);
      expect((await db.call('GET', '/api/me/sessions', undefined, header('x'.repeat(43)))).status).toBe(401);
    });
  });

  describe('DELETE /api/me/sessions/:id', () => {
    it('ends one of the caller\'s own sessions and leaves the rest', async () => {
      const p = await person(1);
      const [theirs] = await db.rows<{ id: string }>('SELECT id FROM sessions WHERE token_hash = $1', [hashToken(p.others[0].Cookie.split('=')[1])]);
      expect((await db.call('DELETE', `/api/me/sessions/${theirs.id}`, undefined, p.session)).status).toBe(204);
      expect(await status(p.others[0])).toBe(401);
      expect(await status(p.session)).toBe(200);
    });

    it('ending the current session also clears the cookie, like logging out', async () => {
      const p = await person();
      const [mine] = await db.rows<{ id: string }>('SELECT id FROM sessions WHERE user_id = $1', [p.userId]);
      const r = await db.call('DELETE', `/api/me/sessions/${mine.id}`, undefined, p.session);
      expect(r.status).toBe(204);
      expect(r.cookie).toMatch(/^__Host-lira_session=; Max-Age=0;/);
      expect(await status(p.session)).toBe(401);
    });

    it('error: another person\'s session, an unknown one and a malformed id are all "not found", and nothing is deleted', async () => {
      const p = await person();
      const other = await person();
      const [theirs] = await db.rows<{ id: string }>('SELECT id FROM sessions WHERE user_id = $1', [other.userId]);
      for (const id of [theirs.id, '00000000-0000-4000-8000-000000000000', 'not-a-uuid', "1' OR '1'='1"]) {
        expect((await db.call('DELETE', `/api/me/sessions/${encodeURIComponent(id)}`, undefined, p.session)).status, id).toBe(404);
      }
      expect(await status(other.session)).toBe(200);
      expect((await db.call('DELETE', `/api/me/sessions/${theirs.id}`)).status).toBe(401);
    });

    it('error: a forged origin is refused before anything happens', async () => {
      const p = await person(1);
      const [mine] = await db.rows<{ id: string }>('SELECT id FROM sessions WHERE token_hash = $1', [hashToken(p.others[0].Cookie.split('=')[1])]);
      expect((await db.call('DELETE', `/api/me/sessions/${mine.id}`, undefined, { ...p.session, Origin: 'https://evil.example' })).status).toBe(403);
      expect(await status(p.others[0])).toBe(200);
    });
  });

  describe('POST /api/me/sessions/revoke-others', () => {
    it('ends every other session of the caller, keeps this one, and touches nobody else', async () => {
      const p = await person(2);
      const bystander = await person(1);
      const r = await db.call('POST', '/api/me/sessions/revoke-others', undefined, p.session);
      expect(r).toMatchObject({ status: 200, body: { ended: 2 } });
      expect(await status(p.session)).toBe(200);
      for (const s of p.others) expect(await status(s)).toBe(401);
      expect(await status(bystander.session)).toBe(200);
      expect(await status(bystander.others[0])).toBe(200);
    });

    it('error: needs a session and a real origin, and says zero when there is nothing else to end', async () => {
      const p = await person();
      expect((await db.call('POST', '/api/me/sessions/revoke-others')).status).toBe(401);
      expect((await db.call('POST', '/api/me/sessions/revoke-others', undefined, { ...p.session, Origin: 'https://evil.example' })).status).toBe(403);
      expect((await db.call('POST', '/api/me/sessions/revoke-others', undefined, p.session)).body).toEqual({ ended: 0 });
    });
  });

  describe('POST /api/me/password', () => {
    const change = (p: { session: Record<string, string> }, body: unknown) => db.call('POST', '/api/me/password', body, p.session);

    it('changes the password, ends every other session, keeps this one and records who did it', async () => {
      const p = await person(1);
      expect((await change(p, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD })).status).toBe(204);
      expect((await db.call('POST', '/api/auth/login', { email: p.email, password: PASSWORD })).status).toBe(401);
      expect((await db.call('POST', '/api/auth/login', { email: p.email, password: NEW_PASSWORD })).status).toBe(200);
      expect(await status(p.session)).toBe(200);
      expect(await status(p.others[0])).toBe(401);
      expect(await audit(p.userId, 'auth.password_change')).toEqual([{ outcome: 'ok', detail: { endedSessions: 1 } }]);
      expect(JSON.stringify(await db.rows('SELECT detail FROM audit_log WHERE actor = $1', [p.userId]))).not.toContain(NEW_PASSWORD);
    });

    it('error: a wrong current password is refused with its code, changes nothing and is audited', async () => {
      const p = await person(1);
      const r = await change(p, { currentPassword: 'not-the-password-1', newPassword: NEW_PASSWORD });
      expect(r).toMatchObject({ status: 401, body: { error: { code: 'wrong_password' } } });
      expect((await db.call('POST', '/api/auth/login', { email: p.email, password: PASSWORD })).status).toBe(200);
      expect(await status(p.others[0])).toBe(200);
      expect((await audit(p.userId, 'auth.password_change')).map(a => a.outcome)).toEqual(['denied']);
    });

    it('error: five wrong current passwords lock it for the account, even for the right one', async () => {
      const p = await person();
      for (let i = 0; i < 5; i += 1) expect((await change(p, { currentPassword: `wrong-attempt-${i}`, newPassword: NEW_PASSWORD })).status).toBe(401);
      const locked = await change(p, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
      expect(locked).toMatchObject({ status: 429, body: { error: { code: 'locked' } } });
      expect((await db.rows<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [p.userId]))[0].password_hash).toMatch(/^\$argon2id/);
      expect((await db.call('POST', '/api/auth/login', { email: p.email, password: NEW_PASSWORD })).status).toBe(401); // still the old password
    });

    it('error: refuses the current password again, a short one and a leaked one, keeping the old password', async () => {
      const p = await person();
      expect((await change(p, { currentPassword: PASSWORD, newPassword: PASSWORD })).body).toMatchObject({ error: { code: 'invalid_input', fields: { newPassword: expect.any(String) } } });
      expect((await change(p, { currentPassword: PASSWORD, newPassword: 'short' })).status).toBe(400);
      expect((await change(p, { currentPassword: PASSWORD, newPassword: LEAKED })).body).toMatchObject({ error: { code: 'breached_password', fields: { newPassword: BREACHED } } });
      expect((await db.call('POST', '/api/auth/login', { email: p.email, password: PASSWORD })).status).toBe(200);
    });

    it('error: an account with only Google has no password to change', async () => {
      const p = await person();
      await db.admin.query("UPDATE users SET password_hash = NULL, google_sub = $2 WHERE id = $1", [p.userId, `sub-${p.userId}`]);
      expect(await change(p, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD })).toMatchObject({ status: 400, body: { error: { code: 'no_password' } } });
    });

    it('error: unknown fields, a missing field, an oversized body, no session and a forged origin are all refused', async () => {
      const p = await person();
      expect((await change(p, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD, userId: p.userId })).body).toMatchObject({ error: { fields: { userId: expect.any(String) } } });
      expect((await change(p, { newPassword: NEW_PASSWORD })).status).toBe(400);
      expect((await change(p, { currentPassword: 'x'.repeat(20_000), newPassword: NEW_PASSWORD })).status).toBe(413);
      expect((await db.call('POST', '/api/me/password', { currentPassword: PASSWORD, newPassword: NEW_PASSWORD })).status).toBe(401);
      expect((await db.call('POST', '/api/me/password', { currentPassword: PASSWORD, newPassword: NEW_PASSWORD }, { ...p.session, Origin: 'https://evil.example' })).status).toBe(403);
      expect((await db.call('POST', '/api/auth/login', { email: p.email, password: PASSWORD })).status).toBe(200);
    });
  });

  describe('POST /api/me/reauth', () => {
    const reauth = (p: { session: Record<string, string> }, body: unknown) => db.call('POST', '/api/me/reauth', body, p.session);

    it('with the right password answers 204 and notes the time on this session, and audits it', async () => {
      const p = await person();
      expect(await reauthAt(p.userId)).toBeNull();
      expect((await reauth(p, { password: PASSWORD })).status).toBe(204);
      expect(await reauthAt(p.userId)).toBeInstanceOf(Date);
      expect((await audit(p.userId, 'auth.reauth')).map(a => a.outcome)).toEqual(['ok']);
    });

    it('error: a wrong password is refused with its code, notes nothing, and five of them lock it', async () => {
      const p = await person();
      for (let i = 0; i < 5; i += 1) expect(await reauth(p, { password: `wrong-attempt-${i}` })).toMatchObject({ status: 401, body: { error: { code: 'wrong_proof' } } });
      expect(await reauth(p, { password: PASSWORD })).toMatchObject({ status: 429, body: { error: { code: 'locked' } } });
      expect(await reauthAt(p.userId)).toBeNull();
      expect((await audit(p.userId, 'auth.reauth')).map(a => a.outcome)).toEqual(['denied', 'denied', 'denied', 'denied', 'denied', 'denied']);
    });

    it('an account with only Google gets method google, and nothing is recorded', async () => {
      const p = await person();
      await db.admin.query('UPDATE users SET password_hash = NULL, google_sub = $2 WHERE id = $1', [p.userId, `sub-${p.userId}`]);
      expect(await reauth(p, { password: 'anything-at-all' })).toMatchObject({ status: 200, body: { method: 'google' } });
      expect(await reauthAt(p.userId)).toBeNull();
    });

    it('error: nothing, both, an unknown field, a code that is too long, no session and a forged origin are all refused', async () => {
      const p = await person();
      for (const body of [{}, { password: PASSWORD, code: '123456' }, { password: PASSWORD, extra: 1 }, { code: '1'.repeat(40) }]) expect((await reauth(p, body)).status, JSON.stringify(body)).toBe(400);
      expect((await db.call('POST', '/api/me/reauth', { password: PASSWORD })).status).toBe(401);
      expect((await db.call('POST', '/api/me/reauth', { password: PASSWORD }, { ...p.session, Origin: 'https://evil.example' })).status).toBe(403);
      expect(await reauthAt(p.userId)).toBeNull();
    });

    it('marks only the session that asked, not the person\'s other ones', async () => {
      const p = await person(1);
      expect((await reauth(p, { password: PASSWORD })).status).toBe(204);
      const rows = await db.rows<{ reauth_at: Date | null }>('SELECT reauth_at FROM sessions WHERE user_id = $1', [p.userId]);
      expect(rows.filter(r => r.reauth_at !== null)).toHaveLength(1);
    });
  });
});
