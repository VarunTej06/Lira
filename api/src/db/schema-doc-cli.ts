import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATABASE_DIR, MIGRATIONS_DIR, readMigrations, readRepeatables } from './migrate';
import { parseMigrations } from './schemaDoc';
import { renderSchema } from './schemaRender';

/** Writes database/SCHEMA.md from the migrations, views, functions and procedures in database/. Needs no database. */
const text = renderSchema(parseMigrations(readMigrations(MIGRATIONS_DIR)), readRepeatables());
writeFileSync(join(DATABASE_DIR, 'SCHEMA.md'), text, 'utf-8');
process.stdout.write(`Wrote database/SCHEMA.md (${text.split('\n').length} lines)\n`);
