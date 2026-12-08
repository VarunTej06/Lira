import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, MIGRATIONS_DIR, readMigrations, type SqlClient } from '../db/migrate';

/** V23 drops tickets.assignee; a name V22 left behind must survive as an activity entry. */
const runner = (pg: PGlite): SqlClient => ({
  async query(text, values) {
    if (values?.length) {
      const r = await pg.query<Record<string, unknown>>(text, values);
      return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length };
    }
    const all = await pg.exec(text);
    const last = all[all.length - 1];
    return { rows: (last?.rows ?? []) as Record<string, unknown>[], rowCount: last?.affectedRows ?? 0 };
  },
});

let pg: PGlite;
const one = async (sql: string, values: unknown[] = []) => (await pg.query<Record<string, unknown>>(sql, values)).rows[0];
const docOf = async (title: string) => (await one('SELECT doc FROM tickets WHERE title = $1', [title])).doc as { activity?: Record<string, unknown>[]; keep?: string };

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec('CREATE ROLE lira_app NOLOGIN');
  const sql = runner(pg);
  const all = await readMigrations(MIGRATIONS_DIR);
  await applyMigrations(sql, all.filter(m => m.version <= 22));
  const org = String((await one("INSERT INTO organisations (name) VALUES ('Acme') RETURNING id")).id);
  const space = (await one("INSERT INTO spaces (org_id, key, name, icon, color) VALUES ($1, 'AC', 'Acme', 'x', '#336699') RETURNING id", [org])).id;
  const add = (title: string, assignee: string | null, doc: object) => pg.query(
    "INSERT INTO tickets (org_id, space_id, key, type, status, priority, title, assignee, rank, doc) VALUES ($1, $2, $3, 'task', 'todo', 'low', $3, $4, 1, $5::jsonb)", [org, space, title, assignee, JSON.stringify(doc)]);
  await add('no activity yet', 'Gone Person', { keep: 'yes' });
  await add('has activity', 'Ben Twin', { activity: [{ id: 'a1', type: 'comment', author: 'x', authorInitials: 'X', description: 'hi', createdAt: '2026-01-01T00:00:00.000Z' }] });
  await add('no leftover name', null, {});
  expect(await applyMigrations(sql, all.filter(m => m.version <= 23))).toEqual([23]);
});
afterAll(async () => { await pg?.close(); });

describe('V23: tickets.assignee is dropped', () => {
  it('turns a leftover name into one activity entry that fits the activity schema, keeping the rest of the document', async () => {
    const doc = await docOf('no activity yet');
    expect(doc.keep).toBe('yes');
    expect(doc.activity).toHaveLength(1);
    expect(doc.activity?.[0]).toMatchObject({ type: 'field_change', author: 'Lira', authorInitials: 'L', description: 'Assignee cleared: no single member has this name', oldValue: 'Gone Person' });
    expect(String(doc.activity?.[0].id)).toMatch(/^assignee-name-\d+$/);
    expect(String(doc.activity?.[0].createdAt)).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  });

  it('appends after the activity a ticket already has, and leaves a ticket without a leftover name untouched', async () => {
    const doc = await docOf('has activity');
    expect(doc.activity?.map(a => a.id)).toEqual(['a1', expect.stringMatching(/^assignee-name-/)]);
    expect(await docOf('no leftover name')).toEqual({});
  });

  it('removes the column, so a query for it fails', async () => {
    await expect(pg.query('SELECT assignee FROM tickets')).rejects.toThrow(/assignee/);
    expect(await one("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'tickets' AND column_name = 'assignee'")).toEqual({ n: 0 });
  });
});
