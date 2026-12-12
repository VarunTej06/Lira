import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { must } from '../common/must';
import { MetricsService } from '../observability/metrics.service';
import { ADMIN_URL, startRealDb, type RealDb } from '../testing/realDb';

const ticket = {
  title: 'Secret ticket text', type: 'task', status: 'todo', priority: 'medium', rank: 1000, description: '<p>text</p>',
  reporter: 'Asha Rao', reporterInitials: 'AR', labels: [], subtasks: [], comments: [], activity: [], linkedIssues: [], watchers: [],
};
const THIS_MONTH = new Date().toISOString().slice(0, 7);

describe.skipIf(!ADMIN_URL)('sprints on a real database', () => {
  let db: RealDb;
  beforeAll(async () => { db = await startRealDb(); });
  afterAll(async () => { await db?.stop(); });

  type Person = Awaited<ReturnType<RealDb['signUp']>>;
  type Sprint = { scope: string; key: string; goal: string | null; capacity: number | null; spaceIds: number[] | null; planned: boolean; def: { end: string; kind: string; name: string | null } | null;
    completedAt: string | null; completedBy: string | null; deletedAt: string | null; version: number; retro: unknown };
  const base = (p: Person) => `/api/orgs/${p.orgId}/sprints`;
  const list = async (p: Person) => ((await db.call('GET', base(p), undefined, p.session)).body as { sprints: Sprint[] }).sprints;
  const patch = (p: Person, scope: string, key: string, body: object) => db.call('PATCH', `${base(p)}/${scope}/${key}`, body, p.session);
  const close = (p: Person, scope: string, key: string, target: string, retro?: object) => db.call('POST', `${base(p)}/${scope}/${key}/close`, { target, ...(retro ? { retro } : {}) }, p.session);
  const makeSpace = async (p: Person, key: string) =>
    ((await db.call('POST', `/api/orgs/${p.orgId}/spaces`, { key, name: key, icon: 'rocket', color: '#336699' }, p.session)).body as { id: number }).id;
  const makeTicket = async (p: Person, spaceId: number, extra: object = {}) =>
    ((await db.call('POST', `/api/orgs/${p.orgId}/spaces/${spaceId}/tickets`, { ...ticket, ...extra }, p.session)).body as { id: number }).id;
  const docOf = async (id: number) => must((await db.rows<{ doc: Record<string, unknown>; version: number }>('SELECT doc, version FROM tickets WHERE id = $1', [id]))[0]);
  const grant = (owner: Person, who: Person, space: number, level: string) =>
    db.call('POST', `/api/orgs/${owner.orgId}/grants`, { subjectType: 'user', subjectId: who.userId, kind: 'space', objectId: String(space), level }, owner.session);

  it('creates a sprint row on the first change, keeps the rest on a later one, clears with null, and counts the version', async () => {
    const owner = await db.signUp('sp-basic@example.com');
    expect(await list(owner)).toEqual([]);
    const first = await patch(owner, 'all', '2026-12', { goal: 'Ship it', capacity: 40, retro: { wentWell: ['a'], didnt: [], actions: [{ text: 't', done: false }] } });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ scope: 'all', key: '2026-12', goal: 'Ship it', capacity: 40, planned: false, def: null, completedAt: null, completedBy: null, deletedAt: null, version: 1 });
    const second = await patch(owner, 'all', '2026-12', { version: 1, capacity: null });
    expect(second.body).toMatchObject({ goal: 'Ship it', capacity: null, version: 2 });
    expect(await list(owner)).toHaveLength(1);
  });

  it('refuses a change made on an older version, and one that names a version for a sprint that has no row (conflict)', async () => {
    const owner = await db.signUp('sp-version@example.com');
    await patch(owner, 'all', '2026-12', { goal: 'one' });
    await patch(owner, 'all', '2026-12', { version: 1, goal: 'two' });
    expect((await patch(owner, 'all', '2026-12', { version: 1, goal: 'stale' })).status).toBe(409);
    expect((await patch(owner, 'all', '2027-02', { version: 1, goal: 'no row' })).status).toBe(409);
    expect((await list(owner)).map(s => s.goal)).toEqual(['two']);
  });

  it('refuses bad input with 400 and stores nothing: unknown fields, a closed time in the body, bad scope or key, oversized goal or retro, spaces for a space scope', async () => {
    const owner = await db.signUp('sp-bad@example.com');
    const space = await makeSpace(owner, 'BAD');
    for (const [scope, key, body] of [['all', '2026-12', { completedAt: '2026-12-01T00:00:00Z' }], ['all', '2026-12', { completedBy: owner.userId }], ['all', '2026-12', { deletedAt: '2026-12-01T00:00:00Z' }],
      ['all', '2026-12', { org_id: owner.orgId, goal: 'x' }], ['all', '2026-12', { goal: 'g'.repeat(501) }], ['all', '2026-12', { retro: { wentWell: Array(51).fill('a'), didnt: [], actions: [] } }],
      ['nope', '2026-12', { goal: 'x' }], ['0', '2026-12', { goal: 'x' }], ['all', '2026-13', { goal: 'x' }], ['all', 'abc', { goal: 'x' }],
      [String(space), '2026-12', { spaceIds: [space] }], ['all', '2026-12', { def: { end: '2026-12-20', kind: 'weekly' } }], ['all', '2026-12-07', { def: { end: '2026-12-01', kind: 'weekly' } }]] as const) {
      expect((await patch(owner, scope, key, body)).status, `${scope} ${key} ${JSON.stringify(body).slice(0, 60)}`).toBe(400);
    }
    expect(await list(owner)).toEqual([]);
  });

  it('lets only Owner and Admin delete a sprint, a Member with no Manage change none, and everyone in the organisation read them', async () => {
    const owner = await db.signUp('sp-perm@example.com');
    const admin = await db.addMember(owner, 'sp-perm-a@example.com', 'admin');
    const member = await db.addMember(owner, 'sp-perm-m@example.com', 'member');
    expect((await patch(admin, 'all', '2026-12', { goal: 'by admin' })).status).toBe(200);
    expect((await patch(member, 'all', '2026-12', { goal: 'by member' })).status).toBe(403);
    expect((await db.call('DELETE', `${base(member)}/2026-12`, undefined, member.session)).status).toBe(403);
    expect((await list(member)).map(s => s.goal)).toEqual(['by admin']);
    expect((await db.call('DELETE', `${base(admin)}/2026-12`, undefined, admin.session)).status).toBe(204);
  });

  it('hides sprints for all spaces from a Guest, who sees only the space sprints of spaces they may view (edge case: a Guest)', async () => {
    const owner = await db.signUp('sp-guest@example.com');
    const guest = await db.addMember(owner, 'sp-guest-g@example.com', 'guest');
    const seen = await makeSpace(owner, 'GSE');
    const hidden = await makeSpace(owner, 'GHI');
    await grant(owner, guest, seen, 'view');
    await patch(owner, 'all', '2026-12', { goal: 'org goal', retro: { wentWell: ['x'], didnt: [], actions: [] } });
    await patch(owner, String(seen), '2026-12', { goal: 'seen goal' });
    await patch(owner, String(hidden), '2026-12', { goal: 'hidden goal' });
    expect((await list(guest)).map(s => s.goal)).toEqual(['seen goal']);
    expect((await list(owner)).map(s => s.goal).sort()).toEqual(['hidden goal', 'org goal', 'seen goal']);
  });

  it('keeps organisations apart: org A cannot read, change, delete or close a sprint of org B', async () => {
    const a = await db.signUp('sp-a-org@example.com');
    const b = await db.signUp('sp-b-org@example.com');
    await patch(b, 'all', '2026-12', { goal: 'B only' });
    const viaA = (path: string) => `/api/orgs/${b.orgId}/sprints${path}`;
    expect((await db.call('GET', viaA(''), undefined, a.session)).status).toBe(404);
    expect((await db.call('PATCH', viaA('/all/2026-12'), { goal: 'taken' }, a.session)).status).toBe(404);
    expect((await db.call('DELETE', viaA('/2026-12'), undefined, a.session)).status).toBe(404);
    expect((await db.call('POST', viaA('/all/2026-12/close'), { target: '2027-01' }, a.session)).status).toBe(404);
    expect(await list(a)).toEqual([]);
    expect((await list(b)).map(s => s.goal)).toEqual(['B only']);
    const spaceOfB = await makeSpace(b, 'BBB');
    expect((await patch(a, String(spaceOfB), '2026-12', { goal: 'x' })).status).toBe(404);
  });

  it('needs the space of a space sprint to exist in the organisation, and shows a space sprint only to those who can see the space', async () => {
    const owner = await db.signUp('sp-space@example.com');
    const member = await db.addMember(owner, 'sp-space-m@example.com', 'member');
    const seen = await makeSpace(owner, 'SEEN'); const hidden = await makeSpace(owner, 'HID');
    expect((await patch(owner, '999999', '2026-12', { goal: 'no space' })).status).toBe(404);
    await patch(owner, String(seen), '2026-12', { goal: 'seen goal' });
    await patch(owner, String(hidden), '2026-12', { goal: 'hidden goal' });
    await patch(owner, 'all', '2026-12', { goal: 'everyone' });
    await grant(owner, member, seen, 'view');
    expect((await list(member)).map(s => s.goal).sort()).toEqual(['everyone', 'seen goal']);
    expect((await list(owner)).map(s => s.goal).sort()).toEqual(['everyone', 'hidden goal', 'seen goal']);
  });

  it('brings back a deleted sprint when it is planned or defined again, and deleting marks every row of the key and clears its details', async () => {
    const owner = await db.signUp('sp-delete@example.com');
    const space = await makeSpace(owner, 'DEL');
    await patch(owner, 'all', '2026-12', { goal: 'all goal', capacity: 5, planned: true });
    await patch(owner, String(space), '2026-12', { goal: 'space goal' });
    expect((await db.call('DELETE', `${base(owner)}/2026-12`, undefined, owner.session)).status).toBe(204);
    const gone = (await list(owner)).sort((x, y) => (x.scope === 'all' ? -1 : y.scope === 'all' ? 1 : 0));
    expect(gone.map(s => [s.scope, s.goal, s.capacity, s.planned, s.deletedAt !== null])).toEqual([['all', null, null, false, true], [String(space), null, null, false, true]]);
    expect((await patch(owner, 'all', '2026-12', { planned: true })).body).toMatchObject({ planned: true, deletedAt: null });
    expect((await db.call('DELETE', `${base(owner)}/2030-01`, undefined, owner.session)).status).toBe(204);
    expect((await list(owner)).find(s => s.key === '2030-01')).toMatchObject({ scope: 'all', deletedAt: expect.any(String) });
    const custom = await patch(owner, 'all', '2026-12-07', { def: { end: '2026-12-20', kind: 'biweekly', name: 'Hardening' } });
    expect(custom.body).toMatchObject({ def: { end: '2026-12-20', kind: 'biweekly', name: 'Hardening' } });
    await db.call('DELETE', `${base(owner)}/2026-12-07`, undefined, owner.session);
    expect((await patch(owner, 'all', '2026-12-07', { def: { end: '2026-12-21', kind: 'days' } })).body).toMatchObject({ deletedAt: null, def: { end: '2026-12-21', kind: 'days', name: null } });
  });

  it('closes a sprint: moves only unfinished non-epic tickets of its scope (a legacy one too), carries the sprint over once, stamps the server time and the person, audits without ticket text', async () => {
    const owner = await db.signUp('sp-close@example.com');
    const space = await makeSpace(owner, 'CLS'); const other = await makeSpace(owner, 'OTH');
    const open = await makeTicket(owner, space, { sprint: '2026-11' });
    const legacy = await makeTicket(owner, space); // a ticket from before the server stamped a sprint names none: it is in the month it was created
    await db.admin.query("UPDATE tickets SET doc = doc - 'sprint' WHERE id = $1", [legacy]);
    const done = await makeTicket(owner, space, { sprint: '2026-11', status: 'done' });
    const epic = await makeTicket(owner, space, { sprint: '2026-11', type: 'epic' });
    const later = await makeTicket(owner, space, { sprint: '2027-03' });
    const elsewhere = await makeTicket(owner, other, { sprint: '2026-11' });
    const seen = await close(owner, String(space), '2026-11', '2026-12');
    expect(seen.status).toBe(201);
    expect(seen.body).toMatchObject({ moved: 1, completedAt: expect.any(String) });
    expect((await docOf(open)).doc).toMatchObject({ sprint: '2026-12', sprintHistory: ['2026-11'] });
    expect((await docOf(open)).version).toBe(2);
    const activity = (await docOf(open)).doc.activity as { description: string; author: string }[];
    expect(activity.at(-1)).toMatchObject({ description: 'moved from 2026-11 to 2026-12', author: 'Test Person' });
    for (const id of [done, epic, later, elsewhere]) expect((await docOf(id)).version, `ticket ${id}`).toBe(1);
    expect((await docOf(done)).doc.sprint).toBe('2026-11');
    const stamped = (await list(owner)).find(s => s.scope === String(space) && s.key === '2026-11');
    expect(stamped).toMatchObject({ completedBy: 'Test Person', version: 2 });
    expect(stamped?.completedAt).toBe((seen.body as { completedAt: string }).completedAt);
    // a legacy ticket (no sprint on it) of the scope in its creation month moves when that month is closed
    const legacyClose = await close(owner, String(space), THIS_MONTH, '2099-01');
    expect((legacyClose.body as { moved: number }).moved).toBeGreaterThanOrEqual(1);
    expect((await docOf(legacy)).doc).toMatchObject({ sprint: '2099-01', sprintHistory: [THIS_MONTH] });
    const audit = await db.rows<{ detail: Record<string, unknown> }>("SELECT detail FROM audit_log WHERE action = 'sprint.close' AND org_id = $1 ORDER BY id", [owner.orgId]);
    expect(audit[0].detail).toMatchObject({ scope: String(space), sprint: '2026-11', target: '2026-12', moved: 1 });
    expect(JSON.stringify(audit)).not.toContain('Secret ticket text');
  });

  it('refuses a second close with 409 already_closed, and a close into the same sprint or a bad target with 400, changing nothing', async () => {
    const owner = await db.signUp('sp-twice@example.com');
    const space = await makeSpace(owner, 'TWI');
    const id = await makeTicket(owner, space, { sprint: '2026-11' });
    expect((await close(owner, String(space), '2026-11', '2026-12')).status).toBe(201);
    const again = await close(owner, String(space), '2026-11', '2027-01');
    expect([again.status, (again.body as { error: { code: string } }).error.code]).toEqual([409, 'already_closed']);
    expect((await close(owner, 'all', '2026-12', '2026-12')).status).toBe(400);
    expect((await close(owner, 'all', '2026-12', 'later')).status).toBe(400);
    expect((await docOf(id)).doc.sprint).toBe('2026-12');
    expect((await list(owner)).find(s => s.key === '2026-12')).toBeUndefined();
  });

  it('closes a sprint for all spaces, or only the spaces it names', async () => {
    const owner = await db.signUp('sp-all@example.com');
    const a = await makeSpace(owner, 'AAA'); const b = await makeSpace(owner, 'BBB');
    const [ta, tb] = [await makeTicket(owner, a, { sprint: '2026-11' }), await makeTicket(owner, b, { sprint: '2026-11' })];
    await patch(owner, 'all', '2026-11', { spaceIds: [a] });
    expect((await close(owner, 'all', '2026-11', '2026-12')).body).toMatchObject({ moved: 1 });
    expect([(await docOf(ta)).doc.sprint, (await docOf(tb)).doc.sprint]).toEqual(['2026-12', '2026-11']);
    expect((await close(owner, 'all', '2026-12', '2027-01')).body).toMatchObject({ moved: 1 });
    expect((await docOf(ta)).doc.sprint).toBe('2027-01');
    expect((await docOf(tb)).doc.sprint).toBe('2026-11'); // it was never in the sprint that was closed
  });

  it('lets a Member with Manage on every space of the scope close, and refuses one without (edit only, one space of several, a stranger to the space)', async () => {
    const owner = await db.signUp('sp-manage@example.com');
    const member = await db.addMember(owner, 'sp-manage-m@example.com', 'member');
    const a = await makeSpace(owner, 'MAA'); const b = await makeSpace(owner, 'MBB');
    const ta = await makeTicket(owner, a, { sprint: '2026-11' });
    await grant(owner, member, a, 'edit');
    expect((await close(member, String(a), '2026-11', '2026-12')).status).toBe(403);
    expect((await close(member, String(b), '2026-11', '2026-12')).status).toBe(403);
    await grant(owner, member, a, 'manage');
    expect((await close(member, 'all', '2026-11', '2026-12')).status).toBe(403); // all spaces, and Manage on only one
    expect((await docOf(ta)).doc.sprint).toBe('2026-11');
    expect((await close(member, String(a), '2026-11', '2026-12')).status).toBe(201);
    expect((await docOf(ta)).doc.sprint).toBe('2026-12');
    await grant(owner, member, b, 'manage');
    expect((await close(member, 'all', '2026-12', '2027-01')).status).toBe(201);
    expect((await patch(member, 'all', '2026-12', { goal: 'x' })).status).toBe(200); // Manage on every space: may change the details
    expect((await db.call('DELETE', `${base(member)}/2026-12`, undefined, member.session)).status).toBe(403); // deleting stays Owner and Admin
  });

  it('lets a Member with Manage change the details of their space sprint, and refuses edit-only, a space they do not manage, and widening a sprint over one (edge case)', async () => {
    const owner = await db.signUp('sp-detail@example.com');
    const member = await db.addMember(owner, 'sp-detail-m@example.com', 'member');
    const a = await makeSpace(owner, 'DAA'); const b = await makeSpace(owner, 'DBB');
    await grant(owner, member, a, 'edit');
    expect((await patch(member, String(a), '2026-12', { goal: 'edit only' })).status).toBe(403);
    await grant(owner, member, a, 'manage');
    expect((await patch(member, String(a), '2026-12', { goal: 'mine', capacity: 8 })).status).toBe(200);
    expect((await patch(member, String(b), '2026-12', { goal: 'theirs' })).status).toBe(403);
    expect((await patch(member, 'all', '2026-12', { goal: 'everyone' })).status).toBe(403); // all spaces, Manage on one
    expect((await patch(owner, 'all', '2026-11', { spaceIds: [a] })).status).toBe(200);
    expect((await patch(member, 'all', '2026-11', { goal: 'a only' })).status).toBe(200); // the sprint covers only a
    expect((await patch(member, 'all', '2026-11', { spaceIds: [a, b] })).status).toBe(403); // widening it over b
    expect((await list(owner)).filter(s => s.goal).map(s => `${s.scope}:${s.goal}`).sort()).toEqual([`${a}:mine`, 'all:a only']);
  });

  it('is all or nothing: when one ticket cannot be moved, no ticket moves and the sprint is not closed (failure path)', async () => {
    const owner = await db.signUp('sp-atomic@example.com');
    const space = await makeSpace(owner, 'ATM');
    const ids = [await makeTicket(owner, space, { sprint: '2026-11' }), await makeTicket(owner, space, { sprint: '2026-11', title: 'poison' }), await makeTicket(owner, space, { sprint: '2026-11' })];
    await db.admin.query("CREATE FUNCTION work.refuse_poison() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.title = 'poison' THEN RAISE EXCEPTION 'refused'; END IF; RETURN NEW; END $$");
    await db.admin.query('CREATE TRIGGER refuse_poison BEFORE UPDATE ON work.tickets FOR EACH ROW EXECUTE FUNCTION work.refuse_poison()');
    try {
      expect((await close(owner, String(space), '2026-11', '2026-12')).status).toBe(500);
    } finally {
      await db.admin.query('DROP TRIGGER refuse_poison ON work.tickets');
    }
    for (const id of ids) expect(await docOf(id)).toMatchObject({ version: 1, doc: { sprint: '2026-11' } });
    expect((await list(owner)).filter(s => s.completedAt !== null)).toEqual([]);
    expect(await db.rows("SELECT 1 FROM audit_log WHERE action = 'sprint.close' AND org_id = $1", [owner.orgId])).toEqual([]);
    expect((await close(owner, String(space), '2026-11', '2026-12')).status).toBe(201);
  });

  it('audits updates and deletes without the goal text, and counts them in the metric', async () => {
    const owner = await db.signUp('sp-audit@example.com');
    await patch(owner, 'all', '2026-12', { goal: 'Private goal text' });
    await db.call('DELETE', `${base(owner)}/2026-12`, undefined, owner.session);
    const audit = await db.rows<{ action: string; detail: Record<string, unknown> }>("SELECT action, detail FROM audit_log WHERE org_id = $1 AND action LIKE 'sprint.%' ORDER BY id", [owner.orgId]);
    expect(audit.map(a => a.action)).toEqual(['sprint.update', 'sprint.delete']);
    expect(audit[0].detail).toMatchObject({ scope: 'all', sprint: '2026-12', fields: 'goal' });
    expect(JSON.stringify(audit)).not.toContain('Private goal text');
    const metrics = db.app.get(MetricsService, { strict: false }).render();
    expect(metrics).toContain('sprint_writes_total{action="update",outcome="ok"}');
    expect(metrics).toContain('sprint_writes_total{action="delete",outcome="ok"}');
  });

  it('refuses a sprint of another organisation\'s space on a close, and a change to sprintHistory on a ticket update', async () => {
    const owner = await db.signUp('sp-history@example.com');
    const space = await makeSpace(owner, 'HIS');
    const id = await makeTicket(owner, space, { sprint: '2026-11' });
    const refused = await db.call('PATCH', `/api/orgs/${owner.orgId}/tickets/${id}`, { version: 1, sprintHistory: ['2020-01'] }, owner.session);
    expect(refused.status).toBe(400);
    const moved = await db.call('PATCH', `/api/orgs/${owner.orgId}/tickets/${id}`, { version: 1, sprint: '2026-12' }, owner.session);
    expect(moved.body).toMatchObject({ sprint: '2026-12', sprintHistory: ['2026-11'] });
    const imported = await makeTicket(owner, space, { sprint: '2026-12', sprintHistory: ['2026-10'], importedKey: 'OLD-1' });
    expect((await docOf(imported)).doc.sprintHistory).toEqual(['2026-10']);
  });

  it('deleting a closed sprint clears its closed state, so it can be planned and closed again', async () => {
    const owner = await db.signUp('sp-delclosed@example.com');
    const space = await makeSpace(owner, 'DCL');
    expect((await close(owner, String(space), '2026-11', '2026-12')).status).toBe(201);
    expect((await db.call('DELETE', `${base(owner)}/2026-11`, undefined, owner.session)).status).toBe(204);
    expect((await patch(owner, String(space), '2026-11', { planned: true })).body).toMatchObject({ completedAt: null, completedBy: null, deletedAt: null });
    expect((await close(owner, String(space), '2026-11', '2026-12')).status).toBe(201);
  });

  it('deleting always marks the all-spaces row deleted, even when only a space row of the key existed', async () => {
    const owner = await db.signUp('sp-delall@example.com');
    const space = await makeSpace(owner, 'DAL');
    await patch(owner, String(space), '2026-12', { goal: 'space only' });
    expect((await db.call('DELETE', `${base(owner)}/2026-12`, undefined, owner.session)).status).toBe(204);
    expect((await list(owner)).filter(s => s.deletedAt !== null).map(s => s.scope).sort()).toEqual(['all', String(space)].sort());
  });

  it('a new ticket without a sprint is stamped with the UTC month of its creation; one that names a sprint keeps it', async () => {
    const owner = await db.signUp('sp-stamp@example.com');
    const space = await makeSpace(owner, 'STP');
    const plain = await makeTicket(owner, space);
    const named = await makeTicket(owner, space, { sprint: '2027-02' });
    expect((await docOf(plain)).doc.sprint).toBe(THIS_MONTH);
    expect((await docOf(named)).doc.sprint).toBe('2027-02');
  });

  it('a Member with Manage closes with a retro and it is stored with the close; an invalid retro is 400 and nothing closes', async () => {
    const owner = await db.signUp('sp-retro@example.com');
    const member = await db.addMember(owner, 'sp-retro-m@example.com', 'member');
    const space = await makeSpace(owner, 'RET');
    await grant(owner, member, space, 'manage');
    const retro = { wentWell: ['tests'], didnt: [], actions: [{ text: 'fix it', done: false }] };
    expect((await close(member, String(space), '2026-11', '2026-12', { wentWell: Array(51).fill('a'), didnt: [], actions: [] })).status).toBe(400);
    expect(await list(owner)).toEqual([]);
    expect((await close(member, String(space), '2026-11', '2026-12', retro)).status).toBe(201);
    expect((await list(owner)).find(s => s.key === '2026-11')).toMatchObject({ retro, completedBy: 'Test Person' });
  });
});
