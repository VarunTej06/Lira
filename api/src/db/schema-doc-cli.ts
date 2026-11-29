import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DATABASE_DIR, MIGRATIONS_DIR, readMigrations, readRepeatables } from './migrate';
import { parseMigrations } from './schemaDoc';
import { renderSchema } from './schemaRender';

/** Writes database/SCHEMA.md from the migrations, views, functions and procedures in database/. Needs no database. */
async function main(): Promise<void> {
  const text = renderSchema(parseMigrations(await readMigrations(MIGRATIONS_DIR)), await readRepeatables());
  await writeFile(join(DATABASE_DIR, 'SCHEMA.md'), text, 'utf-8');
  process.stdout.write(`Wrote database/SCHEMA.md (${text.split('\n').length} lines)\n`);
}

main().catch(error => {
  process.stderr.write(`Schema doc failed: ${error instanceof Error ? error.message : 'unknown error'}\n`);
  process.exit(1);
});
