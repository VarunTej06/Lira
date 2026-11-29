import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import { quoteIdent } from '../db/identifier';
import { APP_SEARCH_PATH, applyMigrations, applyRepeatables, MIGRATIONS_DIR, readMigrations, readRepeatables } from '../db/migrate';

/** A cloud database needs TLS. A throwaway container on this machine has none, and says so with TEST_DATABASE_SSL=disable. */
export const testSsl = (): { rejectUnauthorized: true } | false => (process.env.TEST_DATABASE_SSL === 'disable' ? false : { rejectUnauthorized: true });

export interface TestDatabase {
  /** The server admin, connected to this database, with the same search path the application has. */
  admin: Client;
  /** How the API connects: as lira_app, so its real permissions are the ones tested, and its password is never touched. */
  appUrl: string;
  drop(): Promise<void>;
}

/**
 * A database of its own for one test file, with every migration, view and procedure applied, dropped at the end. A whole database rather
 * than a schema, because the tables live in fixed schemas (identity, work, calls, audit) that two runs would otherwise share.
 */
export async function createTestDatabase(adminUrl: string): Promise<TestDatabase> {
  const name = `t_${randomBytes(6).toString('hex')}`;
  const server = new URL(adminUrl);
  server.searchParams.delete('sslmode');
  const control = new Client({ connectionString: server.toString(), ssl: testSsl() });
  await control.connect();
  await control.query(`CREATE DATABASE ${quoteIdent(name)}`);
  await control.query("DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lira_app') THEN CREATE ROLE lira_app NOLOGIN; END IF; END $$");
  await control.query('GRANT lira_app TO CURRENT_USER');

  const own = new URL(server.toString());
  own.pathname = `/${name}`;
  const admin = new Client({ connectionString: own.toString(), ssl: testSsl() });
  await admin.connect();
  await applyMigrations(admin, await readMigrations(MIGRATIONS_DIR));
  await applyRepeatables(admin, await readRepeatables());
  await admin.query("SELECT set_config('search_path', $1, false)", [APP_SEARCH_PATH]);

  const app = new URL(own.toString());
  app.searchParams.set('options', `-c search_path=${APP_SEARCH_PATH.replace(/\s/g, '')} -c role=lira_app`);
  return {
    admin,
    appUrl: app.toString(),
    drop: async () => {
      await admin.end().catch(() => undefined);
      await control.query(`DROP DATABASE IF EXISTS ${quoteIdent(name)} WITH (FORCE)`);
      await control.end();
    },
  };
}
