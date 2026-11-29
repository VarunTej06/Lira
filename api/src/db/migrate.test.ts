import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { applyMigrations, readMigrations, MIGRATIONS_DIR, type Migration, type SqlClient } from './migrate';

const dirs: string[] = [];
async function folder(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'lira-mig-'));
  dirs.push(dir);
  await Promise.all(Object.entries(files).map(([name, sql]) => writeFile(join(dir, name), sql)));
  return dir;
}
afterEach(async () => { await Promise.all(dirs.splice(0).map(d => rm(d, { recursive: true, force: true }))); });

describe('readMigrations', () => {
  it('reads numbered files in order, ignoring other files', async () => {
    const m = (await readMigrations(await folder({ 'V2__second.sql': 'SELECT 2;', 'V1__first.sql': 'SELECT 1;', 'notes.txt': 'x', 'README.md': 'y' })));
    expect(m.map(x => [x.version, x.name])).toEqual([[1, 'first'], [2, 'second']]);
    expect(m[0].checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(m[0].checksum).not.toBe(m[1].checksum);
  });

  it('gives the same checksum for the same text and another for changed text', async () => {
    const a = (await readMigrations(await folder({ 'V1__x.sql': 'SELECT 1;' })))[0].checksum;
    expect((await readMigrations(await folder({ 'V1__x.sql': 'SELECT 1;' })))[0].checksum).toBe(a);
    expect((await readMigrations(await folder({ 'V1__x.sql': 'SELECT 1; ' })))[0].checksum).not.toBe(a);
  });

  it('stops on a gap, on a repeat, and on a file that does not start at 1', async () => {
    await expect(readMigrations(await folder({ 'V1__a.sql': '', 'V3__c.sql': '' }))).rejects.toThrow(/without gaps/);
    await expect(readMigrations(await folder({ 'V1__a.sql': '', 'V1__b.sql': '' }))).rejects.toThrow(/without gaps/);
    await expect(readMigrations(await folder({ 'V2__b.sql': '' }))).rejects.toThrow(/without gaps/);
  });

  it('ignores a file whose name is not in the V<number>__<name>.sql form', async () => {
    expect((await readMigrations(await folder({ 'V1__a.sql': '', 'v2__b.sql': '', 'V3-c.sql': '', 'V4__d.txt': '' }))).map(x => x.version)).toEqual([1]);
  });

  it('reads the real migrations of this project, numbered from 1, and the app role has no way to change the audit log', async () => {
    const real = await readMigrations(MIGRATIONS_DIR);
    expect(real.map(m => m.version)).toEqual(real.map((_, i) => i + 1));
    const withoutComments = (sql: string) => sql.split(/\r?\n/).map(line => line.replace(/--.*$/, '')).join('\n');
    const statements = real.flatMap(m => withoutComments(m.sql).split(';')).map(s => s.replace(/\s+/g, ' ').trim());
    const onAudit = statements.filter(s => /^GRANT/i.test(s) && /\baudit_log\b/.test(s) && /lira_app/.test(s));
    expect(onAudit).toEqual(['GRANT SELECT, INSERT ON audit_log TO lira_app']);
    expect(statements.filter(s => /GRANT ALL|SUPERUSER|CREATEDB|CREATEROLE/i.test(s))).toEqual([]);
  });
});

/** A client that records what it was asked, answers the stored checksums, and fails on the text it is told to. */
function fakeClient(stored: Record<number, string>, failOn?: string): { client: SqlClient; asked: string[] } {
  const asked: string[] = [];
  const client: SqlClient = {
    query: async (text: string) => {
      asked.push(text.trim().split(/\s+/).slice(0, 2).join(' '));
      if (failOn && text.includes(failOn)) throw new Error('syntax error');
      const rows = text.includes('FROM public.schema_migrations') ? Object.entries(stored).map(([version, checksum]) => ({ version, checksum })) : [];
      return { rows, rowCount: rows.length };
    },
  };
  return { client, asked };
}
const migration = (version: number, sql: string): Migration => ({ version, name: `m${version}`, sql, checksum: `sum-${version}` });

describe('applyMigrations when something is wrong', () => {
  it('rejects a migration that was changed after it was applied, applies nothing after it, and lets go of the lock', async () => {
    const { client, asked } = fakeClient({ 1: 'an-older-checksum' });
    await expect(applyMigrations(client, [migration(1, 'SELECT 1;'), migration(2, 'SELECT 2;')])).rejects.toThrow(/V1 was changed after it was applied/);
    expect(asked).not.toContain('BEGIN');
    expect(asked.at(-1)).toBe('SELECT pg_advisory_unlock(727274)');
  });

  it('rolls back, stops and unlocks when a migration fails, so the next one is never tried', async () => {
    const { client, asked } = fakeClient({}, 'BROKEN');
    await expect(applyMigrations(client, [migration(1, 'BROKEN SQL'), migration(2, 'SELECT 2;')])).rejects.toThrow('syntax error');
    expect(asked).toContain('ROLLBACK');
    expect(asked).not.toContain('COMMIT');
    expect(asked.filter(a => a === 'BEGIN')).toHaveLength(1);
    expect(asked.at(-1)).toBe('SELECT pg_advisory_unlock(727274)');
  });

  it('applies nothing and reports no versions for an empty list, or when every version is already stored', async () => {
    expect(await applyMigrations(fakeClient({}).client, [])).toEqual([]);
    expect(await applyMigrations(fakeClient({ 1: 'sum-1' }).client, [migration(1, 'SELECT 1;')])).toEqual([]);
  });
});
