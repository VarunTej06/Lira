import { describe, expect, it } from 'vitest';
import { addDays, utcToday } from './entry-days';
import { decodeCursor, deleteEntrySchema, encodeCursor, historyQuery, listEntriesQuery, saveEntrySchema } from './entry-schemas';

const id = '11111111-1111-4111-8111-111111111111';
const today = utcToday();
const good = { scopeType: 'space', scopeId: 'space:6', day: today, done: 'Finished the webhook', doing: 'Retries', blockers: '' };
const range = { scopeType: 'org', from: '2026-12-01', to: '2026-12-31' };

describe('stand-up note schemas', () => {
  it('accept a whole note, trim its text, and take an organisation note without a scope id', () => {
    expect(saveEntrySchema.safeParse(good).success).toBe(true);
    expect(saveEntrySchema.parse({ ...good, done: '  padded  ' }).done).toBe('padded');
    expect(saveEntrySchema.safeParse({ scopeType: 'org', day: today, done: 'x', doing: '', blockers: '', version: 2 }).success).toBe(true);
  });

  it('refuse unknown fields, including a user or organisation named in the body (a forged writer)', () => {
    for (const extra of [{ userId: id }, { user_id: id }, { orgId: id }, { updatedAt: '2026-12-01T00:00:00Z' }, { version: 1, id }]) {
      expect(saveEntrySchema.safeParse({ ...good, ...extra }).success, JSON.stringify(extra)).toBe(false);
    }
    expect(deleteEntrySchema.safeParse({ scopeType: 'org', day: today, version: 1, userId: id }).success).toBe(false);
    expect(listEntriesQuery.safeParse({ scopeType: 'org', day: today, extra: '1' }).success).toBe(false);
  });

  it('refuse a field over 2000 characters, three empty fields, and a text of only spaces', () => {
    for (const field of ['done', 'doing', 'blockers']) expect(saveEntrySchema.safeParse({ ...good, [field]: 'x'.repeat(2001) }).success, field).toBe(false);
    expect(saveEntrySchema.safeParse({ ...good, done: 'x'.repeat(2000) }).success).toBe(true);
    expect(saveEntrySchema.safeParse({ ...good, done: '', doing: '', blockers: '' }).success).toBe(false);
    expect(saveEntrySchema.safeParse({ ...good, done: '   ', doing: ' ', blockers: '' }).success).toBe(false);
  });

  it('refuse a day outside the window, a date that does not exist, and a version that is not a positive whole number', () => {
    for (const day of [addDays(today, -3), addDays(today, 2), '2026-02-30', 'today', '']) expect(saveEntrySchema.safeParse({ ...good, day }).success, day).toBe(false);
    expect(saveEntrySchema.safeParse({ ...good, day: addDays(today, -2) }).success).toBe(true);
    for (const v of [0, -1, 1.5, '1']) expect(saveEntrySchema.safeParse({ ...good, version: v }).success, String(v)).toBe(false);
    expect(deleteEntrySchema.safeParse({ scopeType: 'org', day: addDays(today, -3), version: 1 }).success).toBe(false);
    expect(deleteEntrySchema.safeParse({ scopeType: 'org', day: today }).success).toBe(false);
  });

  it('refuse a scope id with forbidden characters or too long, an organisation note with an id, and a space note without one', () => {
    for (const scopeId of ['space 6', 'space:6;drop', '../x', 'a'.repeat(81), '']) expect(saveEntrySchema.safeParse({ ...good, scopeId }).success, scopeId).toBe(false);
    expect(saveEntrySchema.safeParse({ ...good, scopeType: 'org' }).success).toBe(false);
    expect(saveEntrySchema.safeParse({ ...good, scopeType: 'project', scopeId: undefined }).success).toBe(false);
    expect(saveEntrySchema.safeParse({ ...good, scopeType: 'team' }).success).toBe(false);
  });
});

describe('stand-up history query', () => {
  it('accept a range of up to 31 days with a page size, and strings from a query line', () => {
    expect(historyQuery.safeParse(range).success).toBe(true);
    expect(historyQuery.parse({ ...range, limit: '100', userId: id }).limit).toBe(100);
  });

  it('refuse a range over 31 days, one that ends before it starts, a page over 100, and a bad person or date', () => {
    for (const bad of [{ to: '2027-01-02' }, { from: '2026-12-31', to: '2026-12-01' }, { limit: '101' }, { limit: '0' }, { userId: 'me' }, { from: 'yesterday' }, { cursor: 'x'.repeat(201) }, { extra: 1 }]) {
      expect(historyQuery.safeParse({ ...range, ...bad }).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it('cursors survive a round trip and a cursor this server did not make is refused', () => {
    expect(decodeCursor(encodeCursor('2026-12-04', id))).toEqual({ day: '2026-12-04', id });
    for (const bad of ['', 'abc', Buffer.from('2026-12-04|nope').toString('base64url'), Buffer.from("2026-12-04|x'; DROP").toString('base64url')]) expect(decodeCursor(bad), bad).toBeNull();
  });
});
