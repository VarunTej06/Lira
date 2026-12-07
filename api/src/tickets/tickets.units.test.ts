import { describe, expect, it } from 'vitest';
import { commentBodySchema, createTicketSchema, deleteTicketSchema, updateTicketSchema } from './schemas';

const ticket = {
  title: ' Fix the board ', type: 'task', status: 'todo', priority: 'medium', rank: 1000, description: '<p>text</p>',
  reporter: 'Asha Rao', reporterInitials: 'AR', labels: [], subtasks: [], comments: [], activity: [], linkedIssues: [], watchers: [],
};

describe('ticket schemas', () => {
  it('accepts a whole ticket and trims the title', () => {
    expect(createTicketSchema.parse(ticket).title).toBe('Fix the board');
  });

  it('refuses fields a request must never set: id, organisation, key, version, space and attachments', () => {
    for (const extra of [{ id: 1 }, { org_id: 'x' }, { orgId: 'x' }, { key: 'A-1' }, { version: 3 }, { spaceId: 2 }, { attachments: [] }, { createdAt: '2026-11-20T10:00:00Z' }, { doc: {} }]) {
      expect(createTicketSchema.safeParse({ ...ticket, ...extra }).success, JSON.stringify(extra)).toBe(false);
    }
  });

  it('refuses bad values: empty title, unknown type or priority, a huge title, a bad date, a comment with extra fields', () => {
    const bad = [{ title: '  ' }, { type: 'story' }, { priority: 'urgent' }, { title: 'x'.repeat(501) }, { dueDate: 'tomorrow' }, { rank: Number.NaN },
      { labels: Array.from({ length: 51 }, () => 'a') }, { comments: [{ id: '1', author: 'a', authorInitials: 'A', content: 'x', createdAt: '2026-11-20T10:00:00Z', isAdmin: true }] }];
    for (const extra of bad) expect(createTicketSchema.safeParse({ ...ticket, ...extra }).success, JSON.stringify(extra).slice(0, 60)).toBe(false);
  });

  it('needs a version and a change to update, lets some fields be cleared with null, and never lets a required one be', () => {
    expect(updateTicketSchema.safeParse({ title: 'x' }).success).toBe(false);
    expect(updateTicketSchema.safeParse({ version: 1 }).success).toBe(false);
    expect(updateTicketSchema.safeParse({ version: 1, title: 'x' }).success).toBe(true);
    expect(updateTicketSchema.safeParse({ version: 1, assigneeId: null, dueDate: null, parentId: null }).success).toBe(true);
    expect(updateTicketSchema.safeParse({ version: 1, title: null }).success).toBe(false);
    expect(updateTicketSchema.safeParse({ version: 1, status: null }).success).toBe(false);
  });

  it('takes a statusLog when a ticket is created, and refuses it in an update, also an empty one or null', () => {
    const statusLog = [{ from: 'todo', to: 'done', at: '2026-01-01T00:00:00.000Z' }];
    expect(createTicketSchema.safeParse({ ...ticket, statusLog }).success).toBe(true);
    expect(createTicketSchema.safeParse({ ...ticket, statusLog: Array.from({ length: 501 }, () => statusLog[0]) }).success).toBe(false);
    for (const value of [statusLog, [], null]) {
      expect(updateTicketSchema.safeParse({ version: 1, statusLog: value }).success, JSON.stringify(value)).toBe(false);
    }
  });

  it('takes resolvedAt when a ticket is created, and refuses it in an update, also null or a bad date', () => {
    const resolvedAt = '2026-01-01T00:00:00.000Z';
    expect(createTicketSchema.safeParse({ ...ticket, resolvedAt }).success).toBe(true);
    for (const value of [resolvedAt, null, 'not a date']) {
      expect(updateTicketSchema.safeParse({ version: 1, resolvedAt: value }).success, String(value)).toBe(false);
    }
  });

  it('refuses unknown fields in an update, and a change of space', () => {
    expect(updateTicketSchema.safeParse({ version: 1, spaceId: 2 }).success).toBe(false);
    expect(updateTicketSchema.safeParse({ version: 1, key: 'X-1' }).success).toBe(false);
    expect(updateTicketSchema.safeParse({ version: 1, attachments: [] }).success).toBe(false);
  });

  it('takes the assignee as a user id or null, and refuses a name, a number, or an id that is not a uuid', () => {
    const id = '6b0c9a3e-1d8e-4a52-9d0e-3f7a4c8f2b11';
    expect(createTicketSchema.safeParse({ ...ticket, assigneeId: id }).success).toBe(true);
    expect(createTicketSchema.safeParse(ticket).success).toBe(true);
    expect(createTicketSchema.safeParse({ ...ticket, assigneeId: null }).success).toBe(true);
    expect(updateTicketSchema.safeParse({ version: 1, assigneeId: id }).success).toBe(true);
    expect(updateTicketSchema.safeParse({ version: 1, assigneeId: null }).success).toBe(true);
    for (const extra of [{ assignee: 'Asha Rao' }, { assigneeId: 'Asha Rao' }, { assigneeId: 7 }, { assigneeId: '' }]) {
      expect(createTicketSchema.safeParse({ ...ticket, ...extra }).success, JSON.stringify(extra)).toBe(false);
    }
    expect(updateTicketSchema.safeParse({ version: 1, assignee: 'Asha Rao' }).success).toBe(false);
    expect(updateTicketSchema.safeParse({ version: 1, assigneeId: 'x' }).success).toBe(false);
  });

  it('keeps the original key of an imported ticket as a short text, and refuses a long or non-text one', () => {
    expect(createTicketSchema.parse({ ...ticket, importedKey: 'CERT-14' }).importedKey).toBe('CERT-14');
    expect(updateTicketSchema.safeParse({ version: 1, importedKey: 'CERT-14' }).success).toBe(true);
    for (const importedKey of ['x'.repeat(101), 14, null]) {
      expect(createTicketSchema.safeParse({ ...ticket, importedKey }).success, String(importedKey).slice(0, 20)).toBe(false);
    }
  });

  it('needs a version to delete', () => {
    expect(deleteTicketSchema.safeParse({}).success).toBe(false);
    expect(deleteTicketSchema.safeParse({ version: 2 }).success).toBe(true);
  });
});

describe('server-owned fields', () => {
  const owned = { statusLog: [], resolvedAt: '2026-01-01T00:00:00.000Z', activity: [], comments: [], reporter: 'Asha Rao', reporterInitials: 'AR', blockedAt: '2026-01-01T00:00:00.000Z', watchers: ['AR'] };

  it('takes every one of them when a ticket is created (an import brings its history)', () => {
    expect(createTicketSchema.safeParse({ ...ticket, ...owned }).success).toBe(true);
  });

  it('refuses each one in an update, also empty or null', () => {
    for (const [name, value] of Object.entries(owned)) {
      for (const v of [value, null]) expect(updateTicketSchema.safeParse({ version: 1, [name]: v }).success, `${name} ${JSON.stringify(v)}`).toBe(false);
    }
  });

  it('refuses a comment whose text is empty or too long, and one with extra fields', () => {
    expect(commentBodySchema.safeParse({ content: 'Looks good' }).success).toBe(true);
    for (const body of [{ content: '   ' }, { content: '' }, { content: 'x'.repeat(100001) }, { content: 'x', authorId: 'y' }, {}]) {
      expect(commentBodySchema.safeParse(body).success, JSON.stringify(body).slice(0, 40)).toBe(false);
    }
  });

  it('takes file ids with or without text, and refuses none, too many, repeated or malformed ones', () => {
    const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    expect(commentBodySchema.safeParse({ content: '', attachmentIds: [id(1)] }).success).toBe(true);
    expect(commentBodySchema.safeParse({ content: 'x', attachmentIds: Array.from({ length: 20 }, (_, i) => id(i)) }).success).toBe(true);
    const refused = commentBodySchema.safeParse({ content: ' ', attachmentIds: [] });
    expect(refused.success).toBe(false);
    expect(JSON.stringify(refused.error?.issues)).toContain('Write a comment or add a file.');
    for (const body of [{ content: 'x', attachmentIds: Array.from({ length: 21 }, (_, i) => id(i)) }, { content: 'x', attachmentIds: [id(1), id(1)] }, { content: 'x', attachmentIds: ['1'] }, { content: 'x', attachments: [] }]) {
      expect(commentBodySchema.safeParse(body).success, JSON.stringify(body).slice(0, 40)).toBe(false);
    }
  });

  it('accepts the file references an imported comment brings, and refuses extra fields or a bad id in them', () => {
    const c = { id: '1', author: 'a', authorInitials: 'A', content: 'x', createdAt: '2026-11-20T10:00:00Z' };
    const ref = { id: '6b0c9a3e-1d8e-4a52-9d0e-3f7a4c8f2b11', name: 'a.png', size: 3, type: 'image/png', createdAt: '2026-11-20T10:00:00Z' };
    expect(createTicketSchema.safeParse({ ...ticket, comments: [{ ...c, attachments: [ref] }] }).success).toBe(true);
    for (const bad of [{ ...ref, url: 'x' }, { ...ref, id: 'nope' }, { ...ref, size: -1 }]) {
      expect(createTicketSchema.safeParse({ ...ticket, comments: [{ ...c, attachments: [bad] }] }).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it('accepts a comment with or without an author id, and refuses an id that is not a uuid', () => {
    const c = { id: '1', author: 'a', authorInitials: 'A', content: 'x', createdAt: '2026-11-20T10:00:00Z' };
    expect(createTicketSchema.safeParse({ ...ticket, comments: [c, { ...c, authorId: '6b0c9a3e-1d8e-4a52-9d0e-3f7a4c8f2b11' }] }).success).toBe(true);
    expect(createTicketSchema.safeParse({ ...ticket, comments: [{ ...c, authorId: 'nope' }] }).success).toBe(false);
  });
});
