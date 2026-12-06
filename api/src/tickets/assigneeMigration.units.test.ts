import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, MIGRATIONS_DIR, readMigrations, type SqlClient } from '../db/migrate';

/** The ticket assignee migration (V22), run on a database made by V1 to V21 that already holds tickets with a name for an assignee. */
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
const person = async (name: string, email: string) => String((await one("INSERT INTO users (email, name, password_hash) VALUES ($1, $2, 'h') RETURNING id", [email, name])).id);
const ticketOf = async (org: string, space: unknown, title: string, assignee: string | null) => {
  await pg.query(
    "INSERT INTO tickets (org_id, space_id, key, type, status, priority, title, assignee, rank) VALUES ($1, $2, $3, 'task', 'todo', 'low', $3, $4, 1)", [org, space, title, assignee]);
};
const stored = async (title: string) => one('SELECT assignee, assignee_id FROM tickets WHERE title = $1', [title]);

let ann: string; let org: string; let other: string;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec('CREATE ROLE lira_app NOLOGIN');
  const sql = runner(pg);
  const all = await readMigrations(MIGRATIONS_DIR);
  await applyMigrations(sql, all.filter(m => m.version <= 21));
  ann = await person('Ann Lee', 'ann@x.co'); const ben = await person('Ben Twin', 'ben@x.co');
  const twin = await person('Ben Twin', 'ben2@x.co'); const outsider = await person('Zed Elsewhere', 'zed@x.co');
  org = String((await one("INSERT INTO organisations (name) VALUES ('Acme') RETURNING id")).id);
  other = String((await one("INSERT INTO organisations (name) VALUES ('Other') RETURNING id")).id);
  const space = (await one("INSERT INTO spaces (org_id, key, name, icon, color) VALUES ($1, 'AC', 'Acme', 'x', '#336699') RETURNING id", [org])).id;
  const otherSpace = (await one("INSERT INTO spaces (org_id, key, name, icon, color) VALUES ($1, 'OT', 'Other', 'x', '#336699') RETURNING id", [other])).id;
  await pg.query("INSERT INTO memberships (org_id, user_id, role) VALUES ($1, $2, 'owner'), ($1, $3, 'member'), ($1, $4, 'member'), ($5, $6, 'owner')", [org, ann, ben, twin, other, outsider]);
  await ticketOf(org, space, 'one match', 'Ann Lee');
  await ticketOf(org, space, 'two matches', 'Ben Twin');
  await ticketOf(org, space, 'nobody', 'Gone Person');
  await ticketOf(org, space, 'member of another org', 'Zed Elsewhere');
  await ticketOf(org, space, 'unassigned', null);
  await ticketOf(other, otherSpace, 'other org', 'Ann Lee');
  expect(await applyMigrations(sql, all.filter(m => m.version <= 22))).toEqual([22]);
});
afterAll(async () => { await pg?.close(); });

describe('V22: tickets.assignee_id backfill', () => {
  it('sets the id when the name is exactly one member of the ticket\'s organisation, and drops the old name', async () => {
    expect(await stored('one match')).toEqual({ assignee: null, assignee_id: ann });
  });

  it('keeps the old name and sets no id when two members have that name', async () => {
    expect(await stored('two matches')).toEqual({ assignee: 'Ben Twin', assignee_id: null });
  });

  it('keeps the old name and sets no id when nobody matches, also a person who belongs only to another organisation', async () => {
    expect(await stored('nobody')).toEqual({ assignee: 'Gone Person', assignee_id: null });
    expect(await stored('member of another org')).toEqual({ assignee: 'Zed Elsewhere', assignee_id: null });
    expect(await stored('unassigned')).toEqual({ assignee: null, assignee_id: null });
    expect(await stored('other org')).toEqual({ assignee: 'Ann Lee', assignee_id: null }); // Ann is not a member of that organisation
  });

  it('refuses an assignee who is not a member of the ticket\'s organisation, and unassigns when the membership goes', async () => {
    await expect(pg.query("UPDATE tickets SET assignee_id = $1 WHERE title = 'nobody'", [ann])).resolves.toBeDefined();
    await expect(pg.query("UPDATE tickets SET assignee_id = $1 WHERE title = 'other org'", [ann])).rejects.toThrow(/foreign key/);
    await pg.query('DELETE FROM memberships WHERE org_id = $1 AND user_id = $2', [org, ann]);
    expect(await one("SELECT assignee_id, org_id FROM tickets WHERE title = 'one match'")).toEqual({ assignee_id: null, org_id: org });
  });
});
