import { Client } from 'pg';
import { applyMigrations, applyRepeatables, ensureAppRole, readMigrations, readRepeatables, MIGRATIONS_DIR } from './migrate';

/**
 * Prepares a database: creates the application role, applies the migrations, then the views, functions and procedures that changed. Run it as the server's admin, never as the application.
 *   ADMIN_DATABASE_URL  the admin connection
 *   APP_DB_PASSWORD     the password to give the lira_app role
 *   DATABASE_SSL        `disable` only for a local test database
 */
async function main(): Promise<void> {
  const url = process.env.ADMIN_DATABASE_URL;
  const password = process.env.APP_DB_PASSWORD;
  if (!url || !password) throw new Error('Set ADMIN_DATABASE_URL and APP_DB_PASSWORD');
  const client = new Client({ connectionString: url, ssl: process.env.DATABASE_SSL === 'disable' ? false : { rejectUnauthorized: true } });
  await client.connect();
  try {
    await ensureAppRole(client, password);
    const applied = await applyMigrations(client, await readMigrations(MIGRATIONS_DIR));
    process.stdout.write(applied.length ? `Applied migrations: ${applied.join(', ')}\n` : 'No new migration.\n');
    const objects = await applyRepeatables(client, await readRepeatables());
    process.stdout.write(objects.length ? `Created or replaced: ${objects.join(', ')}\n` : 'No view, function or procedure changed.\n');
  } finally {
    await client.end();
  }
}

main().catch(error => {
  process.stderr.write(`Migration failed: ${error instanceof Error ? error.message : 'unknown error'}\n`);
  process.exit(1);
});
