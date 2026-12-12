import { describe, expect, it } from 'vitest';
import { updateTicketSchema } from './schemas';
import { carryOver, effectiveSprint, SPRINT_HISTORY_MAX, sprintMoveRecords, updateRecords } from './serverOwned';

const who = { id: 'u1', name: 'Asha Rao' };
const at = new Date('2026-12-11T10:00:00.000Z');
const stored = (extra: Record<string, unknown> = {}) => ({ status: 'todo', createdAt: '2026-10-15T08:00:00.000Z', ...extra });

describe('effectiveSprint', () => {
  it('is the sprint a ticket names, or the month it was created in when it names none', () => {
    expect(effectiveSprint('2026-11', '2026-10-15T08:00:00.000Z')).toBe('2026-11');
    expect(effectiveSprint(undefined, '2026-10-15T08:00:00.000Z')).toBe('2026-10');
    expect(effectiveSprint('', '2026-10-31T23:59:59.000Z')).toBe('2026-10');
  });
});

describe('carryOver', () => {
  it('adds the earlier sprint once, only when moving to a later one', () => {
    expect(carryOver(undefined, '2026-11', '2026-12')).toEqual(['2026-11']);
    expect(carryOver(['2026-11'], '2026-11', '2026-12')).toEqual(['2026-11']);
    expect(carryOver(['2026-10'], '2026-11', '2026-12')).toEqual(['2026-10', '2026-11']);
  });

  it('leaves the list alone for a move to an earlier or the same sprint, bad stored values, and keeps only the last entries when full (edge cases)', () => {
    expect(carryOver(['2026-10'], '2026-12', '2026-11')).toEqual(['2026-10']);
    expect(carryOver(undefined, '2026-12', '2026-12')).toEqual([]);
    expect(carryOver('not a list', '2026-11', '2026-12')).toEqual(['2026-11']);
    const full = Array.from({ length: SPRINT_HISTORY_MAX }, (_, i) => `2000-${String(i % 12 + 1).padStart(2, '0')}-${i}`);
    const next = carryOver(full, '2026-11', '2026-12');
    expect([next.length, next.at(-1)]).toEqual([SPRINT_HISTORY_MAX, '2026-11']);
  });
});

describe('updateRecords and the carry-over', () => {
  it('appends the earlier sprint when an update moves a ticket to a later one, counting a ticket with no sprint as in its creation month', () => {
    expect(updateRecords(stored({ sprint: '2026-11' }), { sprint: '2026-12' }, who, at).sprintHistory).toEqual(['2026-11']);
    expect(updateRecords(stored(), { sprint: '2026-12' }, who, at).sprintHistory).toEqual(['2026-10']);
  });

  it('writes nothing for an earlier sprint, the same sprint, a cleared sprint, or a sprint already in the list (edge cases)', () => {
    expect(updateRecords(stored({ sprint: '2026-12' }), { sprint: '2026-11' }, who, at)).not.toHaveProperty('sprintHistory');
    expect(updateRecords(stored({ sprint: '2026-11' }), { sprint: '2026-11' }, who, at)).not.toHaveProperty('sprintHistory');
    expect(updateRecords(stored({ sprint: '2026-11' }), { sprint: null }, who, at)).not.toHaveProperty('sprintHistory');
    expect(updateRecords(stored({ sprint: '2026-11', sprintHistory: ['2026-11'] }), { sprint: '2026-12' }, who, at)).not.toHaveProperty('sprintHistory');
  });
});

describe('sprintMoveRecords', () => {
  it('names the new sprint, the carry-over list and one history entry by the sprint keys, made by the person at the given time', () => {
    const r = sprintMoveRecords({ activity: [{ id: 'old' }], sprintHistory: ['2026-09'] }, '2026-11', '2026-12', who, at) as { sprint: string; sprintHistory: string[]; activity: Record<string, unknown>[] };
    expect([r.sprint, r.sprintHistory, r.activity.length]).toEqual(['2026-12', ['2026-09', '2026-11'], 2]);
    expect(r.activity[1]).toMatchObject({ type: 'field_change', author: 'Asha Rao', authorInitials: 'AR', description: 'moved from 2026-11 to 2026-12', createdAt: '2026-12-11T10:00:00.000Z' });
  });
});

describe('the ticket update schema', () => {
  it('refuses sprintHistory in an update (it is the server\'s), but still takes sprint', () => {
    expect(updateTicketSchema.safeParse({ version: 1, sprint: '2026-12' }).success).toBe(true);
    expect(updateTicketSchema.safeParse({ version: 1, sprintHistory: ['2026-11'] }).success).toBe(false);
  });
});
