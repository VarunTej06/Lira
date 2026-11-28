import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, applyRepeatables, MIGRATIONS_DIR, readMigrations, readRepeatables, type Repeatable, type SqlClient } from './migrate';
import { parseMigrations } from './schemaDoc';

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
const asApp = async <T,>(work: () => Promise<T>): Promise<T> => {
  await pg.exec('SET ROLE lira_app');
  try { return await work(); } finally { await pg.exec('RESET ROLE'); }
};
const one = async (sql: string, values: unknown[] = []) => (await pg.query<Record<string, unknown>>(sql, values)).rows[0];

beforeAll(async () => {
  pg = new PGlite();
  admin = runner(pg);
  await pg.exec('CREATE ROLE lira_app NOLOGIN');
  await applyMigrations(admin, readMigrations(MIGRATIONS_DIR));
  await applyRepeatables(admin, readRepeatables());
});
afterAll(async () => { await pg?.close(); });

describe('setting up the database', () => {
  it('applies every view, function and procedure, and applying again changes nothing', async () => {
    expect(readRepeatables().map(r => r.name)).toEqual(['views/member_organisations.sql', 'procedures/purge_expired.sql']);
    expect(await applyMigrations(admin, readMigrations(MIGRATIONS_DIR))).toEqual([]);
    expect(await applyRepeatables(admin, readRepeatables())).toEqual([]);
  });

  it('re-creates an object whose file changed, and names the file when one cannot be applied', async () => {
    const view = readRepeatables().find(r => r.name.startsWith('views/'))!;
    const changed: Repeatable = { ...view, sql: `${view.sql}\n-- a comment changes the checksum`, checksum: 'changed' };
    expect(await applyRepeatables(admin, [changed])).toEqual([view.name]);
    await expect(applyRepeatables(admin, [{ name: 'views/broken.sql', sql: 'CREATE VIEW broken AS SELECT * FROM no_such_table', checksum: 'x' }])).rejects.toThrow(/views\/broken\.sql/);
    expect(await applyRepeatables(admin, [view])).toEqual([view.name]); // back as it was
  });

  it('builds exactly the tables and columns that database/SCHEMA.md describes', async () => {
    const built = (await pg.query<{ table_name: string; column_name: string }>(
      "SELECT table_schema || '.' || table_name AS table_name, column_name FROM information_schema.columns WHERE table_schema IN ('public', 'identity', 'work', 'calls', 'audit') AND table_name NOT IN ('schema_migrations', 'schema_objects', 'member_organisations') ORDER BY 1, 2")).rows;
    const described = parseMigrations(readMigrations(MIGRATIONS_DIR)).flatMap(t => t.columns.map(c => ({ table_name: `${t.schema}.${t.name}`, column_name: c.name })))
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
      await applyMigrations(sql, readMigrations(MIGRATIONS_DIR).filter(m => m.version <= 20));
      // the view and procedure as they were made before V21: in public, named without a schema
      const before = readRepeatables().map(r => ({ ...r, sql: r.sql.replace(/identity\.|public\./g, '').replace(/^SET search_path.*$/m, ''), checksum: `old-${r.name}` }));
      await applyRepeatables(sql, before);
      await old.exec("INSERT INTO users (email, name, password_hash) VALUES ('kept@x.co', 'Kept', 'h')");
      expect((await old.query("SELECT to_regclass('public.member_organisations') AS v")).rows[0]).toEqual({ v: 'member_organisations' });

      expect(await applyMigrations(sql, readMigrations(MIGRATIONS_DIR))).toEqual([21]);
      expect(await applyRepeatables(sql, readRepeatables())).toEqual(['views/member_organisations.sql', 'procedures/purge_expired.sql']);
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
