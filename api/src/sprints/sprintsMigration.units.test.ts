import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, MIGRATIONS_DIR, readMigrations, type SqlClient } from '../db/migrate';

/** V25 copies the four shared settings values that held sprints into rows, run on a database made by V1 to V24 that already holds them. */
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
let good: string; let broken: string; let odd: string;
const one = async (sql: string, values: unknown[] = []) => (await pg.query<Record<string, unknown>>(sql, values)).rows[0];
const put = (org: string, key: string, value: string) => pg.query('INSERT INTO kv_entries (org_id, owner_id, key, value) VALUES ($1, NULL, $2, $3)', [org, key, value]);
const rowsOf = async (org: string) => (await pg.query<Record<string, unknown>>(
  "SELECT scope, key, goal, capacity, space_ids, planned, to_char(ends_on, 'YYYY-MM-DD') AS ends_on, kind, name, completed_at IS NOT NULL AS closed, deleted_at IS NOT NULL AS deleted, retro FROM sprints WHERE org_id = $1 ORDER BY key, scope", [org])).rows;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec('CREATE ROLE lira_app NOLOGIN');
  const sql = runner(pg);
  await applyMigrations(sql, (await readMigrations(MIGRATIONS_DIR)).filter(m => m.version <= 24));
  [good, broken, odd] = await Promise.all(['Good', 'Broken', 'Odd'].map(async n => String((await one('INSERT INTO organisations (name) VALUES ($1) RETURNING id', [n])).id)));
  await put(good, 'lira_sprint_meta', JSON.stringify({
    '3:2026-11': { goal: 'Ship it', capacity: 40, retro: { wentWell: ['a'], didnt: [], actions: [{ text: 't', done: true }] }, completedAt: '2026-11-30T10:00:00.000Z' },
    'all:2026-12': { goal: 'Everyone', spaceIds: [1, 2, 'x', 0] },
    'all:2026-10': {},
    'all:not-a-key': { goal: 'skipped' },
    '3:2026-09': 'a string, not an object',
  }));
  await put(good, 'lira_planned_sprints', JSON.stringify(['2027-01', 'junk']));
  await put(good, 'lira_deleted_sprints', JSON.stringify(['2026-12']));
  await put(good, 'lira_sprint_defs', JSON.stringify({ '2026-12-07': { start: '2026-12-07', end: '2026-12-20', kind: 'biweekly', name: 'Hardening' }, '2026-12-08': { end: '2026-13-45', kind: 'weekly' }, '2026-12-09': { end: '2026-12-10', kind: 'bogus' } }));
  await put(broken, 'lira_sprint_meta', '{ this is not json');
  await put(broken, 'lira_planned_sprints', '"just a string"');
  await put(broken, 'lira_deleted_sprints', '[null, 5, {"a":1}]');
  await put(broken, 'lira_sprint_defs', '[1, 2]');
  await put(odd, 'lira_sprint_meta', JSON.stringify({ 'all:2026-12': { goal: 'g'.repeat(900), capacity: 5.9, completedAt: 'not a time' }, 'all:2026-11': { capacity: 999999999 } }));
  await put(odd, 'lira_other', '{"keep":"me"}');
  expect(await applyMigrations(sql, (await readMigrations(MIGRATIONS_DIR)).filter(m => m.version <= 25))).toEqual([25]);
});
afterAll(async () => { await pg?.close(); });

describe('the sprints migration (V25)', () => {
  it('copies goal, capacity, retro, closed time, spaces, planned, deleted and custom sprints into rows, and leaves the settings rows in place', async () => {
    const rows = await rowsOf(good);
    expect(rows.map(r => `${r.scope}:${r.key}`)).toEqual(['3:2026-11', 'all:2026-12', 'all:2026-12-07', 'all:2027-01']);
    const by = (scope: string, key: string) => rows.find(r => r.scope === scope && r.key === key);
    expect(by('3', '2026-11')).toMatchObject({ goal: 'Ship it', capacity: 40, closed: true, retro: { wentWell: ['a'], didnt: [], actions: [{ text: 't', done: true }] } });
    expect(by('all', '2026-12')).toMatchObject({ goal: 'Everyone', space_ids: [1, 2], deleted: true });
    expect(by('all', '2027-01')).toMatchObject({ planned: true, deleted: false });
    expect(by('all', '2026-12-07')).toMatchObject({ ends_on: '2026-12-20', kind: 'biweekly', name: 'Hardening' });
    expect((await one("SELECT count(*)::int AS n FROM kv_entries WHERE key LIKE 'lira_sprint%' OR key LIKE 'lira_%_sprints'")).n).toBe(9);
  });

  it('skips a value that is not valid JSON or has the wrong shape (edge: malformed settings) without failing the migration', async () => {
    expect(await rowsOf(broken)).toEqual([]);
  });

  it('skips an entry that does not fit (a bad time or capacity) and keeps the valid parts of the others', async () => {
    const rows = await rowsOf(odd);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ scope: 'all', key: '2026-12', capacity: 5, closed: false });
    expect(String(rows[0].goal)).toHaveLength(500);
    expect((await one("SELECT value FROM kv_entries WHERE key = 'lira_other'")).value).toBe('{"keep":"me"}');
  });
});
