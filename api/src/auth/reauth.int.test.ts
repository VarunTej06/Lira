import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FakeGoogle } from '../testing/fake-google';
import { ADMIN_URL, startRealDb, type RealDb } from '../testing/realDb';
import { hashToken } from './session';
import { codeFor, stepAt } from './totp';

const PASSWORD = 'a-long-enough-password';
const token = (session: Record<string, string>) => session.Cookie.split('=')[1];
const header = (value: string) => ({ Cookie: `__Host-lira_session=${value}` });

describe.skipIf(!ADMIN_URL)('sensitive actions ask for a recent check, and credential changes end other sessions, on a real database', () => {
  let db: RealDb;
  let tw: RealDb;
  let n = 0;
  beforeAll(async () => { db = await startRealDb(); tw = await startRealDb({ google: new FakeGoogle() }); });
  afterAll(async () => { await db?.stop(); await tw?.stop(); });

  const status = async (at: RealDb, session: Record<string, string>) => (await at.call('GET', '/api/me', undefined, session)).status;
  /** Pretends the sign-in was an hour ago, so only a re-check lets a sensitive action through. */
  const age = (at: RealDb, session: Record<string, string>, column = 'created_at') => at.admin.query(`UPDATE sessions SET ${column} = now() - interval '1 hour' WHERE token_hash = $1`, [hashToken(token(session))]);
  const space = async (p: { orgId: string; session: Record<string, string> }, key: string) => ((await db.call('POST', `/api/orgs/${p.orgId}/spaces`, { key, name: key, icon: 'x', color: '#336699' }, p.session)).body as { id: number }).id;
  const spaceExists = async (orgId: string, id: number) => (await db.rows('SELECT 1 FROM spaces WHERE org_id = $1 AND id = $2', [orgId, id])).length === 1;
  const proof = { code: 'reauth_required', message: 'Please confirm it is you.' };

  describe('@RequireReauth', () => {
    it('refuses deleting a space when the sign-in is old, changes nothing, and lets it through after a re-check', async () => {
      const p = await db.signUp(`guard${++n}@example.com`);
      const id = await space(p, 'GRD');
      await age(db, p.session);
      const refused = await db.call('DELETE', `/api/orgs/${p.orgId}/spaces/${id}`, { version: 1 }, p.session);
      expect(refused).toMatchObject({ status: 403, body: { error: proof } });
      expect(await spaceExists(p.orgId, id)).toBe(true);
      expect((await db.call('POST', '/api/me/reauth', { password: PASSWORD }, p.session)).status).toBe(204);
      expect((await db.call('DELETE', `/api/orgs/${p.orgId}/spaces/${id}`, { version: 1 }, p.session)).status).toBe(204);
      expect(await spaceExists(p.orgId, id)).toBe(false);
    });

    it('asks again once the window has passed since the re-check', async () => {
      const p = await db.signUp(`guard${++n}@example.com`);
      await age(db, p.session);
      await db.call('POST', '/api/me/reauth', { password: PASSWORD }, p.session);
      const id = await space(p, 'WIN');
      await age(db, p.session, 'reauth_at'); // an hour ago, and the setting is twenty minutes
      expect((await db.call('DELETE', `/api/orgs/${p.orgId}/spaces/${id}`, { version: 1 }, p.session)).body).toMatchObject({ error: proof });
      expect(await spaceExists(p.orgId, id)).toBe(true);
    });

    it('lets a fresh sign-in through without a re-check, which is how an account with only Google passes', async () => {
      const p = await db.signUp(`guard${++n}@example.com`);
      await db.admin.query('UPDATE users SET password_hash = NULL, google_sub = $2 WHERE id = $1', [p.userId, `sub-${p.userId}`]);
      const id = await space(p, 'NEW');
      expect((await db.call('DELETE', `/api/orgs/${p.orgId}/spaces/${id}`, { version: 1 }, p.session)).status).toBe(204);
    });

    it('error: the window is the setting, not a fixed number', async () => {
      const short = await startRealDb({ env: { REAUTH_MINUTES: '1' } });
      try {
        const p = await short.signUp('short-window@example.com');
        await short.admin.query("UPDATE sessions SET created_at = now() - interval '2 minutes' WHERE user_id = $1", [p.userId]);
        const id = ((await short.call('POST', `/api/orgs/${p.orgId}/spaces`, { key: 'SHT', name: 'S', icon: 'x', color: '#336699' }, p.session)).body as { id: number }).id;
        expect((await short.call('DELETE', `/api/orgs/${p.orgId}/spaces/${id}`, { version: 1 }, p.session)).body).toMatchObject({ error: proof });
      } finally { await short.stop(); }
    });

    it('also guards changing a role and removing a member, and a re-check opens both', async () => {
      const owner = await db.signUp(`guard${++n}@example.com`);
      const member = await db.addMember(owner, `guard${++n}@example.com`, 'member');
      await age(db, owner.session);
      const role = () => db.call('PATCH', `/api/orgs/${owner.orgId}/members/${member.userId}`, { role: 'viewer' }, owner.session);
      const remove = () => db.call('DELETE', `/api/orgs/${owner.orgId}/members/${member.userId}`, undefined, owner.session);
      expect((await role()).body).toMatchObject({ error: proof });
      expect((await remove()).body).toMatchObject({ error: proof });
      expect((await db.rows<{ role: string }>('SELECT role FROM memberships WHERE org_id = $1 AND user_id = $2', [owner.orgId, member.userId]))[0].role).toBe('member');
      await db.call('POST', '/api/me/reauth', { password: PASSWORD }, owner.session);
      expect((await role()).status).toBe(204);
      expect((await remove()).status).toBe(204);
    });

    it('error: another organisation\'s person gets no help from a fresh sign-in, and a missing session is still 401', async () => {
      const a = await db.signUp(`guard${++n}@example.com`);
      const b = await db.signUp(`guard${++n}@example.com`);
      const id = await space(a, 'TEN');
      expect((await db.call('DELETE', `/api/orgs/${a.orgId}/spaces/${id}`, { version: 1 }, b.session)).status).not.toBe(204);
      expect(await spaceExists(a.orgId, id)).toBe(true);
      expect((await db.call('DELETE', `/api/orgs/${a.orgId}/spaces/${id}`, { version: 1 })).status).toBe(401);
    });
  });

  describe('removing a member', () => {
    it('ends the sessions of someone with no organisation left, and keeps them for someone who still belongs to another', async () => {
      const owner = await db.signUp(`remove${++n}@example.com`);
      const gone = await db.addMember(owner, `remove${++n}@example.com`, 'member');
      const stays = await db.addMember(owner, `remove${++n}@example.com`, 'member');
      await db.admin.query('DELETE FROM memberships WHERE user_id = $1 AND org_id <> $2', [gone.userId, owner.orgId]); // their own workspace is gone: only this one is left
      expect((await db.call('DELETE', `/api/orgs/${owner.orgId}/members/${gone.userId}`, undefined, owner.session)).status).toBe(204);
      expect((await db.call('DELETE', `/api/orgs/${owner.orgId}/members/${stays.userId}`, undefined, owner.session)).status).toBe(204);
      expect(await status(db, gone.session)).toBe(401);
      expect(await status(db, stays.session)).toBe(200);
      const [row] = await db.rows<{ detail: { reason: string; count: number } }>("SELECT detail FROM audit_log WHERE action = 'session.revoke_all' AND actor = $1", [owner.userId]);
      expect(row.detail).toMatchObject({ reason: 'removed_from_last_organisation', count: 1 });
    });

    it('error: a removal that fails (the owner cannot be removed) ends nobody\'s sessions', async () => {
      const owner = await db.signUp(`remove${++n}@example.com`);
      const admin = await db.addMember(owner, `remove${++n}@example.com`, 'admin');
      expect((await db.call('DELETE', `/api/orgs/${owner.orgId}/members/${owner.userId}`, undefined, admin.session)).status).toBe(400);
      expect(await status(db, owner.session)).toBe(200);
    });
  });

  describe('two-step sign-in', () => {
    const logIn = async (email: string) => header((await tw.call('POST', '/api/auth/login', { email, password: PASSWORD })).cookie?.split(';')[0].split('=')[1] ?? '');
    async function turnOn(session: Record<string, string>) {
      const { secret } = (await tw.call('POST', '/api/me/two-step/begin', undefined, session)).body as { secret: string };
      const confirmed = await tw.call('POST', '/api/me/two-step/confirm', { code: codeFor(secret, stepAt(Date.now())) }, session);
      return { secret, status: confirmed.status, recovery: (confirmed.body as { recoveryCodes: string[] }).recoveryCodes };
    }

    it('turning it on ends the other sessions and keeps this one; turning it off does the same', async () => {
      const email = `two-end${++n}@example.com`;
      const p = await tw.signUp(email);
      const other = await logIn(email);
      const on = await turnOn(p.session);
      expect(on.status).toBe(200);
      expect(await status(tw, other)).toBe(401);
      expect(await status(tw, p.session)).toBe(200);
      const third = (await tw.call('POST', '/api/auth/login', { email, password: PASSWORD })).body as { challenge: string };
      const signedIn = await tw.call('POST', '/api/auth/login/two-step', { challenge: third.challenge, code: on.recovery[0] });
      const session = header(signedIn.cookie?.split(';')[0].split('=')[1] ?? '');
      expect(await status(tw, session)).toBe(200);
      expect((await tw.call('POST', '/api/me/two-step/disable', { code: on.recovery[1] }, p.session)).status).toBe(204);
      expect(await status(tw, session)).toBe(401);
      expect(await status(tw, p.session)).toBe(200);
      expect((await tw.rows("SELECT 1 FROM audit_log WHERE actor = $1 AND action = 'session.revoke_others'", [p.userId])).length).toBe(2);
    });

    it('error: a wrong code when turning it off ends nobody', async () => {
      const email = `two-keep${++n}@example.com`;
      const p = await tw.signUp(email);
      await turnOn(p.session);
      const other = await tw.call('POST', '/api/auth/login', { email, password: PASSWORD });
      expect(other.status).toBe(200); // a challenge, no session yet
      expect((await tw.call('POST', '/api/me/two-step/disable', { code: '000000' }, p.session)).status).toBe(403);
      expect(await status(tw, p.session)).toBe(200);
    });

    it('a re-check needs the code, not the password, once it is on', async () => {
      const p = await tw.signUp(`two-reauth${++n}@example.com`);
      const on = await turnOn(p.session);
      expect(await tw.call('POST', '/api/me/reauth', { password: PASSWORD }, p.session)).toMatchObject({ status: 401, body: { error: { code: 'wrong_proof' } } });
      expect((await tw.call('POST', '/api/me/reauth', { code: codeFor(on.secret, stepAt(Date.now()) + 1) }, p.session)).status).toBe(204);
      expect((await tw.call('POST', '/api/me/reauth', { code: on.recovery[0] }, p.session)).status).toBe(204);
      expect((await tw.call('POST', '/api/me/reauth', { code: on.recovery[0] }, p.session)).status).toBe(401); // a recovery code works once
    });
  });
});
