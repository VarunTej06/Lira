import { describe, expect, it } from 'vitest';
import { appendActivity, blockedChange, buildComment, canEditComment, changedFields, createRecords, initialsOf, stampSubtasks, updateRecords } from './serverOwned';

const at = new Date('2026-12-07T10:00:00.000Z');
const NOW = at.toISOString();
const who = { id: '6b0c9a3e-1d8e-4a52-9d0e-3f7a4c8f2b11', name: 'Asha Rao' };

describe('initialsOf', () => {
  it('takes the first letters of the first two words, upper case', () => {
    expect([initialsOf('Asha Rao'), initialsOf('asha'), initialsOf('  Mary  Jane Watson '), initialsOf('')]).toEqual(['AR', 'A', 'MJ', '']);
  });
});

describe('createRecords', () => {
  const input = { subtasks: [{ id: 's1', title: 't', completed: false, createdAt: '2020-01-01T00:00:00.000Z' }], blocked: true };

  it('sets reporter, watchers, the created entry, subtask times and blockedAt from the person and the server clock', () => {
    const r = createRecords(input, who, at) as Record<string, unknown> & { activity: Record<string, unknown>[]; subtasks: { createdAt: string }[] };
    expect([r.reporter, r.reporterInitials, r.watchers, r.blockedAt, r.subtasks[0].createdAt]).toEqual(['Asha Rao', 'AR', ['AR'], NOW, NOW]);
    expect(r.activity).toHaveLength(1);
    expect(r.activity[0]).toMatchObject({ type: 'created', author: 'Asha Rao', authorInitials: 'AR', description: 'created this issue', createdAt: NOW });
    expect(typeof r.activity[0].id).toBe('string');
  });

  it('stamps the UTC month of the creation time as the sprint when none is named, and keeps a named one (edge case: late on the last day of a month)', () => {
    expect(createRecords(input, who, at)).toMatchObject({ sprint: '2026-12' });
    expect(createRecords(input, who, new Date('2026-11-30T23:59:59.000Z'))).toMatchObject({ sprint: '2026-11' });
    expect(createRecords({ ...input, sprint: '2027-01' }, who, at)).not.toHaveProperty('sprint');
    expect(createRecords({ ...input, sprint: '' }, who, at)).toMatchObject({ sprint: '2026-12' });
  });

  it('writes nothing for an import, and no blockedAt for an unblocked ticket', () => {
    expect(createRecords({ ...input, importedKey: 'CERT-1' }, who, at)).toEqual({});
    expect(createRecords({ subtasks: [] }, who, at)).not.toHaveProperty('blockedAt');
  });
});

describe('updateRecords', () => {
  const stored = { status: 'todo', title: 'Old', priority: 'medium', blocked: false, activity: [{ id: 'a' }], subtasks: [{ id: 's1', createdAt: '2020-01-01T00:00:00.000Z' }] };

  it('adds a status_change entry with the labels the app shows, the status log and the done time', () => {
    const r = updateRecords(stored, { status: 'done' }, who, at) as { activity: Record<string, unknown>[]; statusLog: unknown[]; resolvedAt: string };
    expect(r.activity.map(a => a.id)).toHaveLength(2);
    expect(r.activity[1]).toMatchObject({ type: 'status_change', description: 'changed status', oldValue: 'To Do', newValue: 'Done', createdAt: NOW });
    expect([r.statusLog, r.resolvedAt]).toEqual([[{ from: 'todo', to: 'done', at: NOW }], NOW]);
  });

  it('adds one field_change entry for the fields that really changed, with old and new when it is one short field', () => {
    const one = updateRecords(stored, { title: 'New', priority: 'medium', rank: 5 }, who, at) as { activity: Record<string, unknown>[] };
    expect(one.activity[1]).toMatchObject({ type: 'field_change', description: 'changed title', oldValue: 'Old', newValue: 'New' });
    const two = updateRecords(stored, { title: 'New', priority: 'high' }, who, at) as { activity: Record<string, unknown>[] };
    expect(two.activity[1]).toMatchObject({ description: 'changed title, priority' });
    expect(two.activity[1]).not.toHaveProperty('oldValue');
  });

  it('writes nothing when nothing changed (edge: the app sends the whole draft)', () => {
    expect(updateRecords(stored, { title: 'Old', status: 'todo', blocked: false, labels: undefined }, who, at)).toEqual({});
  });

  it('names a description without copying it into the history, and stamps blockedAt and new subtasks', () => {
    const r = updateRecords(stored, { description: 'x', blocked: true, subtasks: [{ id: 's1', createdAt: 'x' }, { id: 's2', createdAt: 'x' }] }, who, at) as { activity: Record<string, unknown>[]; blockedAt: string; subtasks: { id: string; createdAt: string }[] };
    expect(r.activity[1]).toMatchObject({ description: 'changed description, subtasks' });
    expect(r.activity[1]).not.toHaveProperty('newValue');
    expect(r.blockedAt).toBe(NOW);
    expect(r.subtasks.map(s => s.createdAt)).toEqual(['2020-01-01T00:00:00.000Z', NOW]);
  });
});

describe('appendActivity', () => {
  it('starts a log, appends, and keeps the last 2000', () => {
    expect(appendActivity(undefined, [{ id: 'x' } as never])).toHaveLength(1);
    const full = Array.from({ length: 2000 }, (_, i) => ({ id: String(i) }));
    const next = appendActivity(full, [{ id: 'new' } as never]);
    expect([next.length, next[0].id, next[1999].id]).toEqual([2000, '1', 'new']);
  });
});

describe('blockedChange', () => {
  it('stamps on blocking, clears on unblocking, and leaves everything else', () => {
    expect([blockedChange(undefined, true, at), blockedChange(false, true, at), blockedChange(true, false, at), blockedChange(true, null, at)]).toEqual([NOW, NOW, null, null]);
    expect([blockedChange(true, true, at), blockedChange(undefined, false, at), blockedChange(false, undefined, at)]).toEqual([undefined, undefined, undefined]);
  });
});

describe('stampSubtasks', () => {
  it('replaces the sent time of a new subtask and keeps the stored time of an old one', () => {
    const r = stampSubtasks([{ id: 'a', createdAt: '1999-01-01T00:00:00.000Z' }, { id: 'b', createdAt: '1999-01-01T00:00:00.000Z' }], [{ id: 'a', createdAt: '2020-02-02T00:00:00.000Z' }], at) as { createdAt: string }[];
    expect(r.map(s => s.createdAt)).toEqual(['2020-02-02T00:00:00.000Z', NOW]);
  });

  it('copes with nothing stored and nothing sent', () => {
    expect([stampSubtasks(undefined, undefined, at), stampSubtasks([{ id: 'a' }], null, at)]).toEqual([[], [{ id: 'a', createdAt: NOW }]]);
  });
});

describe('changedFields', () => {
  it('treats null and missing as the same, and compares arrays by value', () => {
    expect(changedFields({ labels: ['a'], dueDate: undefined }, { labels: ['a'], dueDate: null, sprint: 'S1' })).toEqual(['sprint']);
  });
});

describe('comments', () => {
  it('builds a comment from the person and the server time, with a fresh id each time', () => {
    const a = buildComment(who, 'Hello', at); const b = buildComment(who, 'Hello', at);
    expect(a).toMatchObject({ author: 'Asha Rao', authorInitials: 'AR', authorId: who.id, content: 'Hello', createdAt: NOW });
    expect(a.id).not.toBe(b.id);
    expect('attachments' in a).toBe(false);
  });

  it('puts the file references on a comment only when there are some', () => {
    const ref = { id: 'f1', name: 'a.png', size: 1, type: 'image/png', createdAt: NOW };
    expect(buildComment(who, 'x', at, [ref]).attachments).toEqual([ref]);
    expect('attachments' in buildComment(who, 'x', at, [])).toBe(false);
  });

  it('lets the author edit, refuses another person, and leaves a comment without an author to Manage only', () => {
    expect([canEditComment({ authorId: who.id }, who.id, 'edit'), canEditComment({ authorId: 'other' }, who.id, 'edit'), canEditComment({ authorId: 'other' }, who.id, 'manage')]).toEqual([true, false, false]);
    expect([canEditComment({}, who.id, 'edit'), canEditComment({}, who.id, 'manage')]).toEqual([false, true]);
  });
});
