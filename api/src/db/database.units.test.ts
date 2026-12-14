import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, applyRepeatables, MIGRATIONS_DIR, readMigrations, readRepeatables, type Repeatable, type SqlClient } from './migrate';
import { parseMigrations } from './schemaDoc';
import { must } from '../common/must';

/**
 * The real migrations, views and procedures, run in PGlite (PostgreSQL compiled to run inside Node), so the database itself is tested
 * on any machine with no server. The tests that need the whole API against a database are the *.int.test.ts files.
 */
const runner = (pg: PGlite): SqlClient => ({
  async query(text, values) {
    if (values?.length) {
      const r = await pg.query<Record<string, unknown>>(text, values);
      return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length };
    }
    const all = await pg.exec(text); // several statements in one file
    const last = all[all.length - 1];
    return { rows: (last?.rows ?? []) as Record<string, unknown>[], rowCount: last?.affectedRows ?? 0 };
  },
});

let pg: PGlite;
let admin: SqlClient;
type TestScope = 'all' | { org: unknown } | null;
/** Runs `work` as lira_app with a scope, the way the API sets it for a request (null: none, so row-level security shows nothing). */
const asApp = async <T,>(work: () => Promise<T>, scope: TestScope = 'all'): Promise<T> => {
  const [kind, org] = scope === null ? ['', ''] : scope === 'all' ? ['all', ''] : ['org', String(scope.org)];
  await pg.query("SELECT set_config('lira.scope', $1, false), set_config('lira.org_id', $2, false)", [kind, org]);
  await pg.exec('SET ROLE lira_app');
  try { return await work(); } finally { await pg.exec("RESET ROLE; RESET lira.scope; RESET lira.org_id"); }
};
const one = async (sql: string, values: unknown[] = []) => (await pg.query<Record<string, unknown>>(sql, values)).rows[0];

beforeAll(async () => {
  pg = new PGlite();
  admin = runner(pg);
  await pg.exec('CREATE ROLE lira_app NOLOGIN');
  await applyMigrations(admin, await readMigrations(MIGRATIONS_DIR));
  await applyRepeatables(admin, await readRepeatables());
});
afterAll(async () => { await pg?.close(); });

describe('setting up the database', () => {
  it('applies every view, function and procedure, and applying again changes nothing', async () => {
    expect((await readRepeatables()).map(r => r.name)).toEqual(['functions/can_see_org.sql', 'views/member_organisations.sql', 'procedures/purge_expired.sql', 'policies/tenant_isolation.sql']);
    expect(await applyMigrations(admin, await readMigrations(MIGRATIONS_DIR))).toEqual([]);
    expect(await applyRepeatables(admin, await readRepeatables())).toEqual([]);
  });

  it('re-creates an object whose file changed, and names the file when one cannot be applied', async () => {
    const view = must((await readRepeatables()).find(r => r.name.startsWith('views/')));
    const changed: Repeatable = { ...view, sql: `${view.sql}\n-- a comment changes the checksum`, checksum: 'changed' };
    expect(await applyRepeatables(admin, [changed])).toEqual([view.name]);
    await expect(applyRepeatables(admin, [{ name: 'views/broken.sql', sql: 'CREATE VIEW broken AS SELECT * FROM no_such_table', checksum: 'x' }])).rejects.toThrow(/views\/broken\.sql/);
    expect(await applyRepeatables(admin, [view])).toEqual([view.name]); // back as it was
  });

  it('builds exactly the tables and columns that database/SCHEMA.md describes', async () => {
    const built = (await pg.query<{ table_name: string; column_name: string }>(
      "SELECT table_schema || '.' || table_name AS table_name, column_name FROM information_schema.columns WHERE table_schema IN ('public', 'identity', 'work', 'calls', 'audit') AND table_name NOT IN ('schema_migrations', 'schema_objects', 'member_organisations') ORDER BY 1, 2")).rows;
    const described = parseMigrations(await readMigrations(MIGRATIONS_DIR)).flatMap(t => t.columns.map(c => ({ table_name: `${t.schema}.${t.name}`, column_name: c.name })))
      .sort((a, b) => a.table_name.localeCompare(b.table_name) || a.column_name.localeCompare(b.column_name));
    expect(described).toEqual(built);
  });
});

describe('upgrading a database made before the schemas (V21)', () => {
  it('moves the tables with their rows, and replaces the view and procedure that lived in public', async () => {
    const old = new PGlite();
    try {
      const sql = runner(old);
      await old.exec('CREATE ROLE lira_app NOLOGIN');
      await applyMigrations(sql, (await readMigrations(MIGRATIONS_DIR)).filter(m => m.version <= 20));
      // the view and procedure as they were made before V21: in public, named without a schema
      const before = (await readRepeatables()).filter(r => /^(views|procedures)\//.test(r.name)).map(r => ({ ...r, sql: r.sql.replace(/identity\.|public\./g, '').replace(/^SET search_path.*$/m, ''), checksum: `old-${r.name}` }));
      await applyRepeatables(sql, before);
      await old.exec("INSERT INTO users (email, name, password_hash) VALUES ('kept@x.co', 'Kept', 'h')");
      expect((await old.query("SELECT to_regclass('public.member_organisations') AS v")).rows[0]).toEqual({ v: 'member_organisations' });

      expect(await applyMigrations(sql, await readMigrations(MIGRATIONS_DIR))).toEqual([21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31]);
      expect(await applyRepeatables(sql, await readRepeatables())).toEqual(['functions/can_see_org.sql', 'views/member_organisations.sql', 'procedures/purge_expired.sql', 'policies/tenant_isolation.sql']);
      expect((await old.query("SELECT email FROM identity.users")).rows).toEqual([{ email: 'kept@x.co' }]);
      expect((await old.query("SELECT to_regclass('public.member_organisations') AS gone, to_regclass('identity.member_organisations') AS here")).rows[0]).toEqual({ gone: null, here: 'member_organisations' });
      expect((await old.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_name NOT IN ('schema_migrations', 'schema_objects')")).rows[0]).toEqual({ n: 0 });
    } finally { await old.close(); }
  });
});

describe('purge_expired, as the application role', () => {
  it('removes only what has expired from each table and says how many went', async () => {
    const user = await one("INSERT INTO users (email, name, password_hash) VALUES ('p@x.co', 'P', 'h') RETURNING id");
    const org = await one("INSERT INTO organisations (name) VALUES ('Org') RETURNING id");
    await pg.query("INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, 'old1', now() - interval '3 days'), ($1, 'old2', now() - interval '2 days'), ($1, 'recent', now() - interval '1 hour')", [user.id]);
    await pg.query("INSERT INTO login_attempts (key_hash, ok, at) VALUES ('a', false, now() - interval '2 days'), ('b', false, now())");
    await pg.query("INSERT INTO email_tokens (user_id, kind, token_hash, expires_at) VALUES ($1, 'verify', 'h1', now() - interval '3 days'), ($1, 'verify', 'h2', now() + interval '1 day')", [user.id]);
    await pg.query("INSERT INTO reminders_sent (kind, key, user_id, sent_at) VALUES ('call', 'k1', $1, now() - interval '4 days'), ('call', 'k2', $1, now())", [user.id]);
    await pg.query("INSERT INTO invitations (org_id, email, role, token_hash, expires_at) VALUES ($1, 'old@x.co', 'member', 'i1', now() - interval '40 days'), ($1, 'new@x.co', 'member', 'i2', now() + interval '1 day')", [org.id]);
    const removed = await asApp(async () => {
      const out: Record<string, number> = {};
      for (const t of ['sessions', 'login_attempts', 'email_tokens', 'reminders_sent', 'invitations']) out[t] = Number((await one('CALL purge_expired($1, NULL)', [t])).removed);
      return out;
    });
    expect(removed).toEqual({ sessions: 2, login_attempts: 1, email_tokens: 1, reminders_sent: 1, invitations: 1 });
    expect((await one('SELECT count(*) AS n FROM sessions')).n).toBe(1);
  });

  it('removes Viva previews only an hour after they expired, and says how many went', async () => {
    const user = await one("INSERT INTO users (email, name, password_hash) VALUES ('pv@x.co', 'Pv', 'h') RETURNING id");
    const org = await one("INSERT INTO organisations (name) VALUES ('PvOrg') RETURNING id");
    await pg.query("INSERT INTO ai_previews (org_id, user_id, changes, base_versions, status, expires_at) VALUES ($1, $2, '[]', '{}', 'pending', now() - interval '2 hours'), ($1, $2, '[]', '{}', 'applied', now() - interval '61 minutes'), ($1, $2, '[]', '{}', 'expired', now() - interval '10 minutes'), ($1, $2, '[]', '{}', 'pending', now() + interval '5 minutes')", [org.id, user.id]);
    const removed = await asApp(async () => Number((await one("CALL purge_expired('ai_previews', NULL)")).removed));
    expect(removed).toBe(2);
    expect((await one('SELECT count(*)::int AS n FROM ai_previews WHERE org_id = $1', [org.id])).n).toBe(2);
  });

  it('removes Viva undo snapshots only an hour after they expired, and an undo is claimed once whoever asks', async () => {
    const user = await one("INSERT INTO users (email, name, password_hash) VALUES ('un@x.co', 'Un', 'h') RETURNING id");
    const org = await one("INSERT INTO organisations (name) VALUES ('UnOrg') RETURNING id");
    const add = (expires: string) => one(`INSERT INTO ai_undo (org_id, user_id, preview_id, before, created, after_versions, expires_at) VALUES ($1, $2, gen_random_uuid(), '[]', '[]', '{}', now() + interval '${expires}') RETURNING id`, [org.id, user.id]);
    const [old, justExpired, open] = [await add('-2 hours'), await add('-10 minutes'), await add('5 hours')];
    const claim = "UPDATE ai_undo SET undone_at = now() WHERE id = $1 AND org_id = $2 AND user_id = $3 AND undone_at IS NULL AND expires_at > now() RETURNING id";
    expect((await pg.query(claim, [open.id, org.id, user.id])).rows).toHaveLength(1);
    expect((await pg.query(claim, [open.id, org.id, user.id])).rows).toHaveLength(0);
    expect((await pg.query(claim, [justExpired.id, org.id, user.id])).rows).toHaveLength(0);
    const removed = await asApp(async () => Number((await one("CALL purge_expired('ai_undo', NULL)")).removed));
    expect(removed).toBe(1);
    expect((await pg.query('SELECT 1 FROM ai_undo WHERE id = $1', [old.id])).rows).toHaveLength(0);
    expect((await one('SELECT count(*)::int AS n FROM ai_undo WHERE org_id = $1', [org.id])).n).toBe(2);
  });

  it('refuses a table it does not clear, and only the application role may call it', async () => {
    await expect(asApp(() => one("CALL purge_expired('users', NULL)"))).rejects.toThrow(/not a table it clears/);
    await pg.exec('CREATE ROLE someone_else NOLOGIN');
    await pg.exec('SET ROLE someone_else');
    try { await expect(pg.query("CALL purge_expired('sessions', NULL)")).rejects.toThrow(/permission denied/); } finally { await pg.exec('RESET ROLE'); }
  });
});

describe('member_organisations, as the application role', () => {
  it('lists each workspace of a person with their role, and hides Sprints only for a person whose shared spaces all keep them', async () => {
    const [ann, bob] = [await one("INSERT INTO users (email, name, password_hash) VALUES ('ann@x.co', 'Ann', 'h') RETURNING id"), await one("INSERT INTO users (email, name, password_hash) VALUES ('bob@x.co', 'Bob', 'h') RETURNING id")];
    const org = await one("INSERT INTO organisations (name) VALUES ('Acme') RETURNING id");
    const space = await one("INSERT INTO spaces (org_id, key, name, icon, color) VALUES ($1, 'AC', 'Acme', 'rocket', '#336699') RETURNING id", [org.id]);
    await pg.query("INSERT INTO memberships (org_id, user_id, role) VALUES ($1, $2, 'owner'), ($1, $3, 'member')", [org.id, ann.id, bob.id]);
    await pg.query('INSERT INTO space_shares (org_id, user_id, space_id, sprints) VALUES ($1, $2, $3, false)', [org.id, bob.id, space.id]);
    const rows = (who: unknown) => asApp(async () => (await pg.query<Record<string, unknown>>('SELECT name, role, hide_sprints FROM member_organisations WHERE user_id = $1', [who])).rows);
    expect(await rows(ann.id)).toEqual([{ name: 'Acme', role: 'owner', hide_sprints: false }]);
    expect(await rows(bob.id)).toEqual([{ name: 'Acme', role: 'member', hide_sprints: true }]);
    await pg.query('UPDATE space_shares SET sprints = true WHERE user_id = $1', [bob.id]);
    expect(await rows(bob.id)).toEqual([{ name: 'Acme', role: 'member', hide_sprints: false }]);
  });

  it('reads with the application role own rights: a role that may not read the tables gets nothing through the view', async () => {
    await pg.exec('CREATE ROLE reader NOLOGIN; GRANT USAGE ON SCHEMA identity TO reader; GRANT SELECT ON identity.member_organisations TO reader');
    await pg.exec('SET ROLE reader');
    try { await expect(pg.query('SELECT * FROM member_organisations')).rejects.toThrow(/permission denied/); } finally { await pg.exec('RESET ROLE'); }
  });
});

describe('row-level security: one organisation never sees another', () => {
  const orgs: Record<string, unknown> = {};
  beforeAll(async () => {
    await Promise.all(['Alpha', 'Beta'].map(async name => {
      orgs[name] = (await one('INSERT INTO organisations (name) VALUES ($1) RETURNING id', [name])).id;
      await pg.query("INSERT INTO spaces (org_id, key, name, icon, color) VALUES ($1, $2, $3, 'rocket', '#336699')", [orgs[name], name.slice(0, 2).toUpperCase(), `${name} space`]);
    }));
  });
  const spaceNames = (scope: TestScope) => asApp(async () => (await pg.query<{ name: string }>("SELECT name FROM spaces WHERE name IN ('Alpha space', 'Beta space') ORDER BY name")).rows.map(r => r.name), scope);

  it('is switched on, with a policy, for every table that has an org_id', async () => {
    const missing = (await pg.query<{ t: string }>(`
      SELECT c.table_schema || '.' || c.table_name AS t FROM information_schema.columns c
        JOIN pg_class k ON k.relname = c.table_name JOIN pg_namespace n ON n.oid = k.relnamespace AND n.nspname = c.table_schema
       WHERE c.column_name = 'org_id' AND c.table_schema IN ('identity', 'work', 'calls', 'audit') AND k.relkind = 'r'
         AND (NOT k.relrowsecurity OR NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = k.oid))`)).rows.map(r => r.t);
    expect(missing).toEqual([]);
  });

  it('shows only the organisation of the request, everything to a job that works across organisations, and nothing without a scope', async () => {
    expect(await spaceNames({ org: orgs.Alpha })).toEqual(['Alpha space']);
    expect(await spaceNames({ org: orgs.Beta })).toEqual(['Beta space']);
    expect(await spaceNames('all')).toEqual(['Alpha space', 'Beta space']);
    expect(await spaceNames(null)).toEqual([]);
  });

  it('refuses to write a row into another organisation, and changes nothing there', async () => {
    await expect(asApp(() => pg.query("INSERT INTO spaces (org_id, key, name, icon, color) VALUES ($1, 'XX', 'Sneaky', 'rocket', '#336699')", [orgs.Beta]), { org: orgs.Alpha }))
      .rejects.toThrow(/row-level security/);
    const changed = await asApp(() => pg.query("UPDATE spaces SET name = 'Taken' WHERE name = 'Beta space'"), { org: orgs.Alpha });
    expect(changed.affectedRows).toBe(0);
    expect(await spaceNames('all')).toEqual(['Alpha space', 'Beta space']);
  });

  it('lets any request write an audit event that belongs to no organisation, but only a cross-organisation job read it', async () => {
    await asApp(() => pg.query("INSERT INTO audit_log (actor, action, outcome) VALUES (NULL, 'auth.login', 'ok')"), { org: orgs.Alpha });
    const count = (scope: TestScope) => asApp(async () => Number((await one("SELECT count(*) AS n FROM audit_log WHERE action = 'auth.login'")).n), scope);
    expect(await count({ org: orgs.Alpha })).toBe(0);
    expect(await count('all')).toBe(1);
  });

  it('protects the tables that belong to an organisation only through a parent: the members of a team and the invitees of a call', async () => {
    const person = await one("INSERT INTO users (email, name, password_hash) VALUES ('member@x.co', 'M', 'h') RETURNING id");
    const team = await one("INSERT INTO teams (org_id, name) VALUES ($1, 'Beta team') RETURNING id", [orgs.Beta]);
    await pg.query('INSERT INTO team_members (team_id, user_id) VALUES ($1, $2)', [team.id, person.id]);
    const call = await one("INSERT INTO standup_calls (org_id, title, starts_at, duration_minutes, link) VALUES ($1, 'Beta sync', now(), 15, 'https://meet.google.com/abc-defg-hij') RETURNING id", [orgs.Beta]);
    await pg.query("INSERT INTO standup_invitees (call_id, subject_type, subject_id) VALUES ($1, 'user', $2)", [call.id, person.id]);
    const counts = (scope: TestScope) => asApp(async () => [Number((await one('SELECT count(*) AS n FROM team_members WHERE team_id = $1', [team.id])).n), Number((await one('SELECT count(*) AS n FROM standup_invitees WHERE call_id = $1', [call.id])).n)], scope);
    expect(await counts({ org: orgs.Beta })).toEqual([1, 1]);
    expect(await counts({ org: orgs.Alpha })).toEqual([0, 0]);
    await expect(asApp(() => pg.query('INSERT INTO team_members (team_id, user_id) VALUES ($1, $2)', [team.id, person.id]), { org: orgs.Alpha })).rejects.toThrow(/row-level security/);
  });

  it('hides the sprints of one organisation from another, and refuses a sprint written into another organisation', async () => {
    await pg.query("INSERT INTO sprints (org_id, scope, key, goal) VALUES ($1, 'all', '2026-12', 'Beta goal')", [orgs.Beta]);
    const goals = (scope: TestScope) => asApp(async () => (await pg.query<{ goal: string }>('SELECT goal FROM sprints')).rows.map(r => r.goal), scope);
    expect(await goals({ org: orgs.Beta })).toEqual(['Beta goal']);
    expect(await goals({ org: orgs.Alpha })).toEqual([]);
    await expect(asApp(() => pg.query("INSERT INTO sprints (org_id, scope, key) VALUES ($1, 'all', '2026-11')", [orgs.Beta]), { org: orgs.Alpha })).rejects.toThrow(/row-level security/);
  });

  it('hides the stand-up notes of one organisation from another, refuses one written into another organisation, and keeps the rules of the table', async () => {
    const person = await one("INSERT INTO users (email, name, password_hash) VALUES ('notes@x.co', 'N', 'h') RETURNING id");
    const note = (org: unknown, extra = "'org', '', 'done it', ''") => pg.query(`INSERT INTO standup_entries (org_id, user_id, day, scope_type, scope_id, done, doing) VALUES ($1, $2, '2026-12-10', ${extra})`, [org, person.id]);
    await note(orgs.Beta);
    const count = (scope: TestScope) => asApp(async () => Number((await one('SELECT count(*) AS n FROM standup_entries')).n), scope);
    expect(await count({ org: orgs.Beta })).toBe(1);
    expect(await count({ org: orgs.Alpha })).toBe(0);
    expect(await count(null)).toBe(0);
    await expect(asApp(() => note(orgs.Beta), { org: orgs.Alpha })).rejects.toThrow(/row-level security/);
    expect((await asApp(() => pg.query("UPDATE standup_entries SET done = 'changed'"), { org: orgs.Alpha })).affectedRows).toBe(0);
    // error cases: the same person, scope and day twice; nothing written; a space note without an id; an organisation note with one; too long
    await expect(note(orgs.Beta)).rejects.toThrow(/duplicate key/);
    await expect(note(orgs.Beta, "'org', '', '', ''")).rejects.toThrow(/standup_entry_not_empty/);
    await expect(note(orgs.Beta, "'space', '', 'x', ''")).rejects.toThrow(/standup_entry_scope_needs_id/);
    await expect(note(orgs.Beta, "'org', 'space:1', 'x', ''")).rejects.toThrow(/standup_entry_scope_needs_id/);
    await expect(note(orgs.Beta, "'team', '', 'x', ''")).rejects.toThrow(/check/);
    await expect(pg.query("INSERT INTO standup_entries (org_id, user_id, day, scope_type, done) VALUES ($1, $2, '2026-12-11', 'org', repeat('x', 2001))", [orgs.Beta, person.id])).rejects.toThrow(/check/);
    await note(orgs.Beta, "'space', 'space:1', 'x', ''"); // another scope on the same day is its own note
    expect(await count({ org: orgs.Beta })).toBe(2);
  });

  it('purge_expired clears stand-up notes older than 180 days and keeps newer ones, and refuses a table it does not know', async () => {
    const person = await one("INSERT INTO users (email, name, password_hash) VALUES ('purge-notes@x.co', 'P', 'h') RETURNING id");
    await pg.query("INSERT INTO standup_entries (org_id, user_id, day, scope_type, done) VALUES ($1, $2, (now() AT TIME ZONE 'UTC')::date - 181, 'org', 'old'), ($1, $2, (now() AT TIME ZONE 'UTC')::date - 179, 'org', 'recent')", [orgs.Alpha, person.id]);
    const removed = await asApp(async () => Number((await one("CALL purge_expired('standup_entries', NULL)")).removed));
    expect(removed).toBe(1);
    expect((await pg.query<{ done: string }>('SELECT done FROM standup_entries WHERE user_id = $1', [person.id])).rows).toEqual([{ done: 'recent' }]);
    await expect(asApp(() => pg.query("CALL purge_expired('spaces', NULL)"))).rejects.toThrow(/not a table it clears/);
  });

  it('cannot be switched off by the application role, which does not own the tables', async () => {
    await expect(asApp(() => pg.exec('ALTER TABLE spaces DISABLE ROW LEVEL SECURITY'))).rejects.toThrow(/must be owner/);
    await expect(asApp(() => pg.exec('DROP POLICY tenant ON spaces'))).rejects.toThrow(/must be owner/);
  });
});
