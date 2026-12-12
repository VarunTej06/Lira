import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { must } from '../common/must';
import { ChangesService } from '../realtime/changes.service';
import { ADMIN_URL, startRealDb, type RealDb } from '../testing/realDb';
import { addDays, previousWorkingDay, utcToday } from './entry-days';

const ticket = {
  title: 'Refund webhook', type: 'task', status: 'todo', priority: 'medium', rank: 1000, description: '<p>text</p>',
  reporter: 'Asha Rao', reporterInitials: 'AR', labels: [], subtasks: [], comments: [], activity: [], linkedIssues: [], watchers: [],
};
const today = utcToday();
const text = { done: 'Finished the refund webhook SECRET-NOTE', doing: 'Retries', blockers: 'Sandbox key' };

describe.skipIf(!ADMIN_URL)('written stand-ups on a real database', () => {
  let db: RealDb;
  beforeAll(async () => { db = await startRealDb(); });
  afterAll(async () => { await db?.stop(); });

  type Person = Awaited<ReturnType<RealDb['signUp']>>;
  type Entry = { id: string; userId: string; name: string; day: string; done: string; doing: string; blockers: string; version: number; updatedAt: string; mine: boolean };
  const base = (p: { orgId: string }) => `/api/orgs/${p.orgId}/standup-entries`;
  const ORG = 'scopeType=org';
  const put = (p: Person, body: object | string) => db.call('PUT', `${base(p)}/mine`, body, p.session);
  const del = (p: Person, body: object) => db.call('DELETE', `${base(p)}/mine`, body, p.session);
  const get = (p: Person, query: string, path = '') => db.call('GET', `${base(p)}${path}?${query}`, undefined, p.session);
  const day = async (p: Person, query: string, d = today) => ((await get(p, `${query}&day=${d}`)).body as { entries: Entry[] }).entries;
  const grant = (owner: Person, who: Person, space: number, level: string) =>
    db.call('POST', `/api/orgs/${owner.orgId}/grants`, { subjectType: 'user', subjectId: who.userId, kind: 'space', objectId: String(space), level }, owner.session);
  const makeSpace = async (p: Person, key: string) =>
    ((await db.call('POST', `/api/orgs/${p.orgId}/spaces`, { key, name: key, icon: 'rocket', color: '#336699' }, p.session)).body as { id: number }).id;
  const makeTicket = async (p: Person, spaceId: number, extra: object = {}) =>
    ((await db.call('POST', `/api/orgs/${p.orgId}/spaces/${spaceId}/tickets`, { ...ticket, ...extra }, p.session)).body as { id: number }).id;
  const moveTo = (p: Person, id: number, version: number, status: string) => db.call('PATCH', `/api/orgs/${p.orgId}/tickets/${id}`, { version, status }, p.session);
  const seed = (p: Person, d: string, done = 'old', scope = ['org', '']) =>
    db.admin.query('INSERT INTO standup_entries (org_id, user_id, day, scope_type, scope_id, done) VALUES ($1, $2, $3, $4, $5, $6)', [p.orgId, p.userId, d, scope[0], scope[1], done]);

  it('lets a person write, change and delete their own note, with the version guarding each step', async () => {
    const p = await db.signUp('se-own@example.com');
    const first = await put(p, { scopeType: 'org', day: today, ...text });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ userId: p.userId, day: today, ...text, version: 1, mine: true });
    expect((await put(p, { scopeType: 'org', day: today, ...text })).status).toBe(409); // a second first-save: it must name the version it read
    const second = await put(p, { scopeType: 'org', day: today, ...text, doing: 'Changed', version: 1 });
    expect(second.body).toMatchObject({ doing: 'Changed', version: 2 });
    expect((await put(p, { scopeType: 'org', day: today, ...text, version: 1 })).status).toBe(409); // stale
    expect((await day(p, ORG)).map(e => e.doing)).toEqual(['Changed']);
    expect((await del(p, { scopeType: 'org', day: today, version: 1 })).status).toBe(409);
    expect((await del(p, { scopeType: 'org', day: today, version: 2 })).status).toBe(204);
    expect(await day(p, ORG)).toEqual([]);
    expect((await put(p, { scopeType: 'org', day: today, ...text, version: 1 })).status).toBe(409); // deleted in another window
  });

  it('refuses bad input with 400 and stores nothing: a forged writer or organisation, empty text, too long, a scope without its id, a day out of the window', async () => {
    const p = await db.signUp('se-bad@example.com');
    const other = await db.signUp('se-bad-other@example.com');
    for (const extra of [{ userId: other.userId }, { user_id: other.userId }, { org_id: other.orgId }, { done: '', doing: '', blockers: '' }, { done: 'x'.repeat(2001) },
      { scopeType: 'space' }, { scopeType: 'space', scopeId: 'space 1' }, { scopeId: 'space:1' }, { day: addDays(today, -3) }, { day: '2026-02-30' }, { version: 0 }]) {
      expect((await put(p, { scopeType: 'org', day: today, ...text, ...extra })).status, JSON.stringify(extra).slice(0, 60)).toBe(400);
    }
    expect((await put(p, '{ not json')).status).toBe(400);
    expect(await db.rows('SELECT 1 FROM standup_entries WHERE org_id = $1', [p.orgId])).toEqual([]);
  });

  it('error: a note past its edit window cannot be changed or deleted, and is still there to read', async () => {
    const p = await db.signUp('se-old@example.com');
    const old = addDays(today, -5);
    await seed(p, old);
    expect((await put(p, { scopeType: 'org', day: old, ...text, version: 1 })).status).toBe(400);
    expect((await del(p, { scopeType: 'org', day: old, version: 1 })).status).toBe(400);
    expect((await day(p, ORG, old)).map(e => e.done)).toEqual(['old']);
    const yesterday = await put(p, { scopeType: 'org', day: addDays(today, -1), ...text });
    expect(yesterday.status).toBe(200); // the writer may be a day behind the server's date
    expect((await put(p, { scopeType: 'org', day: addDays(today, -2), ...text })).status).toBe(200); // or, west of UTC after the date rolled over, their yesterday
  });

  it('keeps one person from touching another: each has their own row, and a note cannot be changed or deleted by naming its version', async () => {
    const owner = await db.signUp('se-two@example.com');
    const other = await db.addMember(owner, 'se-two-m@example.com', 'member');
    await put(owner, { scopeType: 'org', day: today, ...text });
    expect((await put(other, { scopeType: 'org', day: today, ...text, version: 1 })).status).toBe(409); // names the owner's version; has no row of their own
    expect((await del(other, { scopeType: 'org', day: today, version: 1 })).status).toBe(409);
    const mine = await put(other, { scopeType: 'org', day: today, done: 'Theirs', doing: '', blockers: '' });
    expect(mine.body).toMatchObject({ userId: other.userId, done: 'Theirs', mine: true });
    const seen = await day(owner, ORG);
    expect(seen.map(e => [e.userId === owner.userId, e.mine, e.done])).toEqual(expect.arrayContaining([[true, true, text.done], [false, false, 'Theirs']]));
    expect(seen.find(e => e.userId === owner.userId)).toMatchObject({ name: 'Test Person', version: 1 });
    expect((await db.rows('SELECT done FROM standup_entries WHERE user_id = $1', [owner.userId]))).toEqual([{ done: text.done }]);
  });

  it('keeps organisations apart: org A cannot read, write, delete, list the history of or moderate a note of org B (404)', async () => {
    const a = await db.signUp('se-a-org@example.com');
    const b = await db.signUp('se-b-org@example.com');
    const made = await put(b, { scopeType: 'org', day: today, ...text });
    const viaA = { orgId: b.orgId, session: a.session } as unknown as Person;
    expect((await get(viaA, `${ORG}&day=${today}`)).status).toBe(404);
    expect((await get(viaA, `${ORG}&from=${today}&to=${today}`, '/history')).status).toBe(404);
    expect((await get(viaA, `${ORG}&day=${today}`, '/changes')).status).toBe(404);
    expect((await put(viaA, { scopeType: 'org', day: today, ...text })).status).toBe(404);
    expect((await del(viaA, { scopeType: 'org', day: today, version: 1 })).status).toBe(404);
    expect((await db.call('DELETE', `${base(b)}/${(made.body as Entry).id}`, undefined, a.session)).status).toBe(404);
    expect(await day(a, ORG)).toEqual([]);
    expect((await db.rows('SELECT 1 FROM standup_entries WHERE org_id = $1', [b.orgId])).length).toBe(1);
    const spaceOfB = await makeSpace(b, 'BBB');
    expect((await get(a, `scopeType=space&scopeId=space:${spaceOfB}&day=${today}`)).status).toBe(404); // org A has no such space
  });

  it('shows a space or project only to people who may view it, and answers 404 (never 403) for read and write when they may not', async () => {
    const owner = await db.signUp('se-vis@example.com');
    const member = await db.addMember(owner, 'se-vis-m@example.com', 'member');
    const space = await makeSpace(owner, 'VIS');
    const scope = `scopeType=space&scopeId=space:${space}`;
    const body = { scopeType: 'space', scopeId: `space:${space}`, day: today, ...text };
    await put(owner, body);
    expect((await get(member, `${scope}&day=${today}`)).status).toBe(404);
    expect((await put(member, body)).status).toBe(404);
    expect((await del(member, { scopeType: 'space', scopeId: `space:${space}`, day: today, version: 1 })).status).toBe(404);
    for (const nowhere of ['scopeType=space&scopeId=space:99999', 'scopeType=space&scopeId=nonsense', 'scopeType=project&scopeId=project:nope', 'scopeType=sprint&scopeId=sprint:bad']) {
      expect((await get(owner, `${nowhere}&day=${today}`)).status, nowhere).toBe(404);
    }
    await grant(owner, member, space, 'view');
    expect((await day(member, scope)).map(e => e.done)).toEqual([text.done]);
    expect((await put(member, { ...body, done: 'Member note' })).status).toBe(200);
    // a project is seen through its own grant, or through the space it is tied to
    await db.call('PUT', `/api/orgs/${owner.orgId}/objects/project/proj-x`, { doc: { id: 'proj-x', name: 'X', key: 'PX', spaceId: space } }, owner.session);
    expect((await get(member, `scopeType=project&scopeId=project:proj-x&day=${today}`)).status).toBe(200);
    const stranger = await db.addMember(owner, 'se-vis-s@example.com', 'member');
    expect((await get(stranger, `scopeType=project&scopeId=project:proj-x&day=${today}`)).status).toBe(404);
  });

  it('lets a Viewer write a note and refuses a Guest (403), while a Guest may still read a space they can see; organisation and all-spaces sprint notes are 404 for a Guest', async () => {
    const owner = await db.signUp('se-roles@example.com');
    const viewer = await db.addMember(owner, 'se-roles-v@example.com', 'viewer');
    const guest = await db.addMember(owner, 'se-roles-g@example.com', 'guest');
    const space = await makeSpace(owner, 'ROL');
    for (const p of [viewer, guest]) await grant(owner, p, space, 'view');
    const space1 = { scopeType: 'space', scopeId: `space:${space}`, day: today, ...text };
    expect((await put(viewer, space1)).status).toBe(200);
    expect((await put(viewer, { scopeType: 'org', day: today, ...text })).status).toBe(200);
    expect((await put(guest, space1)).status).toBe(403);
    expect((await put(guest, { scopeType: 'org', day: today, ...text })).status).toBe(404);
    expect((await del(guest, { scopeType: 'org', day: today, version: 1 })).status).toBe(404);
    expect((await day(guest, `scopeType=space&scopeId=space:${space}`)).map(e => e.userId)).toEqual([viewer.userId]);
    expect((await get(guest, `${ORG}&day=${today}`)).status).toBe(404);
    expect((await get(guest, `${ORG}&from=${today}&to=${today}`, '/history')).status).toBe(404);
    expect((await get(guest, `${ORG}&day=${today}`, '/changes')).status).toBe(404);
    expect((await get(guest, `scopeType=sprint&scopeId=sprint:2026-11:all&day=${today}`)).status).toBe(404);
    expect((await get(guest, `scopeType=sprint&scopeId=sprint:2026-11:${space}&day=${today}`)).status).toBe(200);
    expect((await day(viewer, ORG)).length).toBe(1);
    expect((await db.rows('SELECT 1 FROM standup_entries WHERE user_id = $1', [guest.userId])).length).toBe(0);
  });

  it('lets only an Owner or Admin delete someone else\'s note, audited with the actor and no text, and never edit it', async () => {
    const owner = await db.signUp('se-mod@example.com');
    const admin = await db.addMember(owner, 'se-mod-a@example.com', 'admin');
    const member = await db.addMember(owner, 'se-mod-m@example.com', 'member');
    const id = ((await put(member, { scopeType: 'org', day: today, ...text })).body as Entry).id;
    const path = `${base(owner)}/${id}`;
    expect((await db.call('DELETE', path, undefined, member.session)).status).toBe(403);
    expect((await db.call('PATCH', path, { done: 'edited' }, admin.session)).status).toBe(404); // no route edits a note
    expect((await db.call('PUT', path, { done: 'edited' }, admin.session)).status).toBe(404);
    expect((await db.call('DELETE', `${base(owner)}/not-an-id`, undefined, admin.session)).status).toBe(400);
    expect((await db.call('DELETE', `${base(owner)}/11111111-1111-4111-8111-111111111111`, undefined, admin.session)).status).toBe(404);
    expect((await db.rows('SELECT done FROM standup_entries WHERE org_id = $1', [owner.orgId])).length).toBe(1);
    expect((await db.call('DELETE', path, undefined, admin.session)).status).toBe(204);
    expect(await db.rows('SELECT 1 FROM standup_entries WHERE org_id = $1', [owner.orgId])).toEqual([]);
    const audit = await db.rows<{ actor: string; detail: Record<string, unknown> }>("SELECT actor, detail FROM audit_log WHERE action = 'standup.entry.moderate' AND org_id = $1", [owner.orgId]);
    expect(audit).toEqual([{ actor: admin.userId, detail: { scopeType: 'org', scopeId: '', day: today, created: false, author: member.userId } }]);
  });

  it('audits each save and delete in the same transaction with the scope and day, and never the text; a refused write leaves no row', async () => {
    const p = await db.signUp('se-audit@example.com');
    await put(p, { scopeType: 'org', day: today, ...text });
    await put(p, { scopeType: 'org', day: today, ...text, version: 1 });
    await put(p, { scopeType: 'org', day: today, ...text, version: 1 }); // refused: stale
    await del(p, { scopeType: 'org', day: today, version: 2 });
    const rows = await db.rows<{ action: string; actor: string; source_ip: string; detail: Record<string, unknown> }>("SELECT action, actor, source_ip, detail FROM audit_log WHERE action LIKE 'standup.entry.%' AND org_id = $1 ORDER BY id", [p.orgId]);
    expect(rows.map(r => [r.action, r.detail.created])).toEqual([['standup.entry.save', true], ['standup.entry.save', false], ['standup.entry.delete', false]]);
    expect(rows.every(r => r.actor === p.userId && r.source_ip !== null)).toBe(true);
    expect(rows[0].detail).toEqual({ scopeType: 'org', scopeId: '', day: today, created: true });
    expect(JSON.stringify(rows)).not.toContain('SECRET-NOTE');
  });

  it('publishes a "stand-up" note with no text on a save, a delete and a moderation, and none for a refused write', async () => {
    const owner = await db.signUp('se-pub@example.com');
    const publish = vi.spyOn(db.app.get(ChangesService), 'publish');
    try {
      await put(owner, { scopeType: 'org', day: today, ...text });
      await put(owner, { scopeType: 'org', day: today, ...text }); // refused
      await del(owner, { scopeType: 'org', day: today, version: 1 });
      expect(publish.mock.calls).toEqual([[owner.orgId, { kind: 'standup', spaceId: null }], [owner.orgId, { kind: 'standup', spaceId: null }]]);
      expect(JSON.stringify(publish.mock.calls)).not.toContain('SECRET-NOTE');
    } finally { publish.mockRestore(); }
  });

  it('pages through history newest first within the range, for one person or everyone, and refuses a long range, a bad cursor and a page over 100', async () => {
    const owner = await db.signUp('se-hist@example.com');
    const other = await db.addMember(owner, 'se-hist-m@example.com', 'member');
    for (let i = 0; i < 5; i += 1) await seed(owner, addDays(today, -10 - i), `own ${i}`);
    await seed(other, addDays(today, -11), 'theirs');
    await seed(owner, addDays(today, -60), 'too old');
    const q = `${ORG}&from=${addDays(today, -20)}&to=${today}&limit=2`;
    type Page = { entries: Entry[]; nextCursor: string | null };
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 6; page += 1) {
      const r: Page = (await get(owner, cursor ? `${q}&cursor=${cursor}` : q, '/history')).body as Page;
      expect(r.entries.length).toBeLessThanOrEqual(2);
      seen.push(...r.entries.map(e => `${e.day} ${e.done}`));
      cursor = r.nextCursor;
      if (!cursor) break;
    }
    expect(seen.map(x => x.slice(0, 10))).toEqual([-10, -11, -11, -12, -13, -14].map(n => addDays(today, n)));
    expect(new Set(seen.map(x => x.slice(11)))).toEqual(new Set(['own 0', 'own 1', 'theirs', 'own 2', 'own 3', 'own 4']));
    const mine = (await get(owner, `${q}&userId=${owner.userId}`, '/history')).body as Page;
    expect(mine.entries.every(e => e.userId === owner.userId)).toBe(true);
    expect((await get(owner, `${ORG}&from=${addDays(today, -40)}&to=${today}`, '/history')).status).toBe(400);
    expect((await get(owner, `${q}&cursor=garbage`, '/history')).status).toBe(400);
    expect((await get(owner, `${ORG}&from=${addDays(today, -3)}&to=${today}&limit=101`, '/history')).status).toBe(400);
    expect(((await get(owner, `${ORG}&from=${addDays(today, -20)}&to=${addDays(today, -30)}`, '/history')).status)).toBe(400);
  });

  it('shows a person who has left the organisation as a former member until their note expires', async () => {
    const owner = await db.signUp('se-left@example.com');
    const gone = await db.addMember(owner, 'se-left-m@example.com', 'member');
    await put(gone, { scopeType: 'org', day: today, ...text });
    await db.admin.query('DELETE FROM memberships WHERE org_id = $1 AND user_id = $2', [owner.orgId, gone.userId]);
    expect((await day(owner, ORG)).map(e => e.name)).toEqual(['Former member']);
  });

  it('lists, for each person who wrote a note, the status moves of tickets assigned to them since the previous working day, only of tickets the reader may view', async () => {
    const owner = await db.signUp('se-chg@example.com');
    const member = await db.addMember(owner, 'se-chg-m@example.com', 'member');
    const [visible, hidden] = [await makeSpace(owner, 'CHV'), await makeSpace(owner, 'CHH')];
    await grant(owner, member, visible, 'edit');
    const mk = async (space: number, assignee: Person, title: string) => makeTicket(owner, space, { title, assigneeId: assignee.userId });
    const [a, b, c, d] = [await mk(visible, owner, 'Visible ticket'), await mk(hidden, owner, 'Hidden ticket'), await mk(visible, member, 'Members ticket'), await mk(visible, owner, 'Old move')];
    for (const id of [a, b, c, d]) await moveTo(owner, id, 1, 'inprogress');
    await moveTo(owner, a, 2, 'done');
    await db.admin.query("UPDATE tickets SET doc = jsonb_set(doc, '{statusLog,0,at}', to_jsonb($2::text)) WHERE id = $1 AND jsonb_array_length(doc->'statusLog') = 1", [d, `${addDays(today, -10)}T10:00:00.000Z`]);
    await put(owner, { scopeType: 'org', day: today, ...text });
    await put(member, { scopeType: 'org', day: today, done: 'Mine', doing: '', blockers: '' });
    type Out = { since: string; people: { userId: string; name: string; changes: { key: string; title: string; from: string; to: string; at: string }[] }[] };
    const asOwner = (await get(owner, `${ORG}&day=${today}`, '/changes')).body as Out;
    expect(asOwner.since).toBe(previousWorkingDay(today));
    const mine = must(asOwner.people.find(p => p.userId === owner.userId));
    expect(mine.changes.map(c => `${c.title}: ${c.from} to ${c.to}`)).toEqual(['Visible ticket: todo to inprogress', 'Hidden ticket: todo to inprogress', 'Visible ticket: inprogress to done']);
    expect(mine.changes.every(c => /^[A-Z]+-\d+$/.test(c.key) && !Number.isNaN(Date.parse(c.at)))).toBe(true);
    expect(must(asOwner.people.find(p => p.userId === member.userId)).changes.map(c => c.title)).toEqual(['Members ticket']);
    const asMember = (await get(member, `${ORG}&day=${today}`, '/changes')).body as Out;
    expect(must(asMember.people.find(p => p.userId === owner.userId)).changes.map(c => c.title)).toEqual(['Visible ticket', 'Visible ticket']);
    const inSpace = (await get(owner, `scopeType=space&scopeId=space:${hidden}&day=${today}`, '/changes')).body as Out;
    expect(inSpace.people).toEqual([]); // nobody wrote a note for that space
    await put(owner, { scopeType: 'space', scopeId: `space:${hidden}`, day: today, ...text });
    const hiddenOnly = (await get(owner, `scopeType=space&scopeId=space:${hidden}&day=${today}`, '/changes')).body as Out;
    expect(hiddenOnly.people[0].changes.map(c => c.title)).toEqual(['Hidden ticket']);
  });

  it('answers changes for a sprint and a project by their tickets, and for nobody who wrote nothing, and refuses a scope the reader cannot see', async () => {
    const owner = await db.signUp('se-chg2@example.com');
    const member = await db.addMember(owner, 'se-chg2-m@example.com', 'member');
    const [one, two] = [await makeSpace(owner, 'CH1'), await makeSpace(owner, 'CH2')];
    const inOne = await makeTicket(owner, one, { title: 'In one', assigneeId: owner.userId, sprint: '2026-01' });
    const inTwo = await makeTicket(owner, two, { title: 'In two', assigneeId: owner.userId });
    for (const id of [inOne, inTwo]) await moveTo(owner, id, 1, 'done');
    await db.call('PUT', `/api/orgs/${owner.orgId}/objects/project/proj-one`, { doc: { id: 'proj-one', name: 'One', key: 'ONE', spaceId: one } }, owner.session);
    type Out = { people: { changes: { title: string }[] }[] };
    const titles = async (scope: string) => ((await get(owner, `${scope}&day=${today}`, '/changes')).body as Out).people.flatMap(p => p.changes.map(c => c.title));
    const scopes = [`scopeType=sprint&scopeId=sprint:2026-01:all`, `scopeType=sprint&scopeId=sprint:${today.slice(0, 7)}:all`, `scopeType=sprint&scopeId=sprint:2026-01:${one}`, `scopeType=project&scopeId=project:proj-one`, `scopeType=space&scopeId=space:${two}`];
    for (const s of scopes) await put(owner, { scopeType: s.includes('sprint') ? 'sprint' : s.includes('project') ? 'project' : 'space', scopeId: s.split('scopeId=')[1], day: today, ...text });
    expect(await titles(scopes[0])).toEqual(['In one']);
    expect(await titles(scopes[1])).toEqual(['In two']);
    expect(await titles(scopes[2])).toEqual(['In one']);
    expect(await titles(scopes[3])).toEqual(['In one']);
    expect(await titles(scopes[4])).toEqual(['In two']);
    expect((await get(member, `${scopes[3]}&day=${today}`, '/changes')).status).toBe(404);
    expect((await get(member, `${scopes[0]}&day=${today}`, '/changes')).status).toBe(200); // a sprint is for every member; its tickets are not
    expect(((await get(member, `${scopes[0]}&day=${today}`, '/changes')).body as Out).people.flatMap(p => p.changes)).toEqual([]);
    expect((await get(owner, `${ORG}&day=nope`, '/changes')).status).toBe(400);
  });

  it('sprint:KEY:N needs View on space N: 404 for read, history, changes and write without it, and it works with it; sprint:KEY:all stays for every member but a Guest', async () => {
    const owner = await db.signUp('se-sp@example.com');
    const member = await db.addMember(owner, 'se-sp-m@example.com', 'member');
    const space = await makeSpace(owner, 'SPV');
    const scopeId = `sprint:2026-11:${space}`;
    const q = `scopeType=sprint&scopeId=${scopeId}`;
    await put(owner, { scopeType: 'sprint', scopeId, day: today, ...text });
    expect((await get(member, `${q}&day=${today}`)).status).toBe(404);
    expect((await get(member, `${q}&from=${today}&to=${today}`, '/history')).status).toBe(404);
    expect((await put(member, { scopeType: 'sprint', scopeId, day: today, ...text })).status).toBe(404);
    expect((await get(member, `${q}&day=${today}`, '/changes')).status).toBe(404);
    expect((await get(owner, `scopeType=sprint&scopeId=sprint:2026-11:${space + 1000}&day=${today}`)).status).toBe(404);
    expect((await get(member, `scopeType=sprint&scopeId=sprint:2026-11:all&day=${today}`)).status).toBe(200);
    await grant(owner, member, space, 'view');
    expect((await get(member, `${q}&day=${today}`)).status).toBe(200);
    expect((await get(member, `${q}&from=${today}&to=${today}`, '/history')).status).toBe(200);
    expect((await put(member, { scopeType: 'sprint', scopeId, day: today, ...text })).status).toBe(200);
  });

  it('for a past day the changes list holds no move made after that day (edge case: a move today, asked for yesterday)', async () => {
    const owner = await db.signUp('se-past@example.com');
    const space = await makeSpace(owner, 'PST');
    const id = await makeTicket(owner, space, { title: 'Moved today', assigneeId: owner.userId });
    await moveTo(owner, id, 1, 'inprogress');
    const yesterday = addDays(today, -1);
    await put(owner, { scopeType: 'org', day: yesterday, ...text });
    await put(owner, { scopeType: 'org', day: today, ...text });
    type Out = { people: { changes: { title: string }[] }[] };
    const titles = async (d: string) => ((await get(owner, `${ORG}&day=${d}`, '/changes')).body as Out).people.flatMap(p => p.changes.map(c => c.title));
    expect(await titles(yesterday)).toEqual([]);
    expect(await titles(today)).toEqual(['Moved today']);
  });
});
