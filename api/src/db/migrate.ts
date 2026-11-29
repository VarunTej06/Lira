import { createHash } from 'node:crypto';
import { access, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Client } from 'pg';

export interface Migration { version: number; name: string; sql: string; checksum: string }
/** A view, function or procedure: re-created whenever its file changes, because it holds no data. */
export interface Repeatable { name: string; sql: string; checksum: string }
/** What the runner needs from a connection: pg's Client in the API, PGlite in the tests. */
export interface SqlClient { query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }> }

/** The database folder at the root of the repository; the API image copies it to /database, which is the same place relative to dist/db. */
export const DATABASE_DIR = join(__dirname, '..', '..', '..', 'database');
export const MIGRATIONS_DIR = join(DATABASE_DIR, 'migrations');
/** Where lira_app looks for tables (set on the role by V21): the tables live in these schemas, so the API's queries name tables only. */
export const APP_SEARCH_PATH = 'identity, work, calls, audit, public';
/** Applied in this order, so a view may use a function, a procedure may use both, and a policy may use a function. */
export const REPEATABLE_KINDS = ['functions', 'views', 'procedures', 'policies'] as const;

const checksum = (sql: string): string => createHash('sha256').update(sql).digest('hex');

const FILE = /^V(\d+)__([A-Za-z0-9_]+)\.sql$/;

/** The numbered SQL files of a folder, in order. Two files with one number, or a gap in the numbers, is an error. */
export async function readMigrations(dir: string): Promise<Migration[]> {
  const files = (await readdir(dir)).flatMap(file => { const m = FILE.exec(file); return m ? [{ file, version: Number(m[1]), name: m[2] }] : []; });
  const found = (await Promise.all(files.map(async ({ file, version, name }) => {
    const sql = await readFile(join(dir, file), 'utf-8');
    return { version, name, sql, checksum: checksum(sql) };
  }))).sort((a, b) => a.version - b.version);
  found.forEach((m, i) => {
    if (m.version !== i + 1) throw new Error(`Migrations must be numbered 1, 2, 3 without gaps or repeats; found V${m.version} at position ${i + 1}`);
  });
  return found;
}

/**
 * Applies the migrations that have not run yet, each in its own transaction, and returns their numbers. A file that was already
 * applied must not have changed: its stored checksum is compared, and a difference stops the run. One run at a time (advisory lock).
 */
export async function applyMigrations(client: SqlClient, migrations: readonly Migration[]): Promise<number[]> {
  await client.query('SELECT pg_advisory_lock(727274)');
  try {
    await client.query("SELECT set_config('search_path', $1, false)", [APP_SEARCH_PATH]); // a schema that does not exist yet is skipped
    await client.query(`CREATE TABLE IF NOT EXISTS public.schema_migrations (
      version int PRIMARY KEY, name text NOT NULL, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Map((await client.query('SELECT version, checksum FROM public.schema_migrations')).rows.map(r => [Number(r.version), String(r.checksum)]));
    const applied: number[] = [];
    for (const m of migrations) {
      const before = done.get(m.version);
      if (before !== undefined) {
        if (before !== m.checksum) throw new Error(`Migration V${m.version} was changed after it was applied. Add a new migration instead.`);
        continue;
      }
      try {
        await client.query('BEGIN');
        await client.query(m.sql);
        await client.query('INSERT INTO public.schema_migrations (version, name, checksum) VALUES ($1, $2, $3)', [m.version, m.name, m.checksum]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      }
      applied.push(m.version);
    }
    return applied;
  } finally {
    await client.query('SELECT pg_advisory_unlock(727274)');
  }
}

/** The views, functions and procedures of the database folder, one object per file, in the order they must be applied. */
export async function readRepeatables(dir: string = DATABASE_DIR): Promise<Repeatable[]> {
  const perKind = await Promise.all(REPEATABLE_KINDS.map(async kind => {
    const folder = join(dir, kind);
    if (!(await access(folder).then(() => true, () => false))) return [];
    const files = (await readdir(folder)).filter(f => f.endsWith('.sql')).sort();
    return Promise.all(files.map(async f => {
      const sql = await readFile(join(folder, f), 'utf-8');
      return { name: `${kind}/${f}`, sql, checksum: checksum(sql) };
    }));
  }));
  return perKind.flat();
}

/**
 * Creates or replaces each view, function and procedure whose file is new or changed since it was last applied, each in its own
 * transaction, and returns their names. Run after the migrations, since these objects read the tables. A file that was removed leaves
 * its object in place: dropping one is a migration, because something may still use it.
 */
export async function applyRepeatables(client: SqlClient, items: readonly Repeatable[]): Promise<string[]> {
  await client.query('SELECT pg_advisory_lock(727274)');
  try {
    await client.query("SELECT set_config('search_path', $1, false)", [APP_SEARCH_PATH]); // a schema that does not exist yet is skipped
    await client.query(`CREATE TABLE IF NOT EXISTS public.schema_objects (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Map((await client.query('SELECT name, checksum FROM public.schema_objects')).rows.map(r => [String(r.name), String(r.checksum)]));
    const applied: string[] = [];
    for (const item of items) {
      if (done.get(item.name) === item.checksum) continue;
      try {
        await client.query('BEGIN');
        await client.query(item.sql);
        await client.query(`INSERT INTO public.schema_objects (name, checksum) VALUES ($1, $2)
          ON CONFLICT (name) DO UPDATE SET checksum = EXCLUDED.checksum, applied_at = now()`, [item.name, item.checksum]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw new Error(`${item.name}: ${error instanceof Error ? error.message : 'could not be applied'}`);
      }
      applied.push(item.name);
    }
    return applied;
  } finally {
    await client.query('SELECT pg_advisory_unlock(727274)');
  }
}

/** Creates the application's login role, or sets its password again if it exists. The password is escaped by the driver, never pasted into a file. */
export async function ensureAppRole(client: Client, password: string): Promise<void> {
  const exists = await client.query("SELECT 1 FROM pg_roles WHERE rolname = 'lira_app'");
  const literal = client.escapeLiteral(password);
  await client.query(exists.rowCount ? `ALTER ROLE lira_app LOGIN PASSWORD ${literal}` : `CREATE ROLE lira_app LOGIN PASSWORD ${literal}`);
}
