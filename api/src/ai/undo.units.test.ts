import { describe, expect, it } from 'vitest';
import { changedSince, undoRefusalFor, undoSchema, UndoConflict, UNDO_HOURS } from './undo';

const ID = '6f1c2f6e-3f55-4a1e-9c57-0a1b2c3d4e5f';
const expected = [{ id: 1, key: 'A-1', version: 3 }, { id: 2, key: 'A-2', version: 1 }, { id: 3, key: 'A-3', version: 7 }];

describe('changedSince', () => {
  it('names nothing when every ticket is at the version Viva left it', () => {
    expect(changedSince(expected, new Map([[1, 3], [2, 1], [3, 7]]))).toEqual([]);
  });
  it('names a ticket that was edited, in the order given, and ignores tickets that were not expected', () => {
    expect(changedSince(expected, new Map([[1, 4], [2, 1], [3, 8], [9, 1]]))).toEqual(['A-1', 'A-3']);
  });
  it('names a ticket that is gone, and an older version just the same', () => {
    expect(changedSince(expected, new Map([[1, 2], [3, 7]]))).toEqual(['A-1', 'A-2']);
  });
  it('names nothing when there is nothing to undo', () => {
    expect(changedSince([], new Map())).toEqual([]);
  });
});

describe('undoRefusalFor', () => {
  it('is "not found" when the person has no such undo, so another person or organisation learns nothing', () => {
    expect(undoRefusalFor(undefined)).toMatchObject({ http: 404, outcome: 'unknown' });
  });
  it('is 409 for one already undone and 410 for one past its day', () => {
    expect(undoRefusalFor({ undone: true })).toMatchObject({ http: 409, code: 'ai_undo_used', outcome: 'used' });
    const expired = undoRefusalFor({ undone: false });
    expect(expired).toMatchObject({ http: 410, code: 'ai_undo_expired', outcome: 'expired' });
    expect(expired.message).toContain(String(UNDO_HOURS));
  });
});

describe('undoSchema', () => {
  it('takes only the id of an undo', () => {
    expect(undoSchema.safeParse({ undoId: ID }).success).toBe(true);
  });
  it('refuses a missing id, one that is not a uuid, and any other field', () => {
    expect(undoSchema.safeParse({}).success).toBe(false);
    expect(undoSchema.safeParse({ undoId: 'not-a-uuid' }).success).toBe(false);
    expect(undoSchema.safeParse({ undoId: ID, extra: 1 }).success).toBe(false);
  });
});

describe('UndoConflict', () => {
  it('lists the keys in its message and carries 409 with a code, never ticket text', () => {
    const error = new UndoConflict(['A-1', 'A-3']);
    expect(error.getStatus()).toBe(409);
    expect(error.getResponse()).toMatchObject({ code: 'ai_undo_conflict', message: expect.stringContaining('A-1, A-3') });
  });
});
