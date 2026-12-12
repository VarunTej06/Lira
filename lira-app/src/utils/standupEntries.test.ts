import { describe, expect, it } from 'vitest';
import type { StandupEntry } from '../services/standupsApi';
import { addDays, dayLabel, dayOf, draftOf, draftProblem, emptyDraft, isEditableDay, notesOpenTo, notWrittenYet, NOTE_MAX, othersByName, previousWorkingDay, readableStatus, sameDraft, trimDraft, weekdayLabel } from './standupEntries';

const entry = (over: Partial<StandupEntry>): StandupEntry => ({ id: 'e', userId: 'u', name: 'Asha', day: '2026-12-04', done: 'a', doing: '', blockers: '', version: 1, updatedAt: '', mine: false, ...over });

describe('days', () => {
  it('takes the person\'s own calendar date and adds days across a month and a year', () => {
    expect(dayOf(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('looks back from Monday to Friday, from a weekend to Friday, and otherwise one day', () => {
    expect(previousWorkingDay('2026-12-07')).toBe('2026-12-04'); // Monday
    expect(previousWorkingDay('2026-12-06')).toBe('2026-12-04'); // Sunday
    expect(previousWorkingDay('2026-12-05')).toBe('2026-12-04'); // Saturday
    expect(previousWorkingDay('2026-12-09')).toBe('2026-12-08');
  });

  it('allows editing today and yesterday only, and not tomorrow or older days', () => {
    expect(isEditableDay('2026-12-09', '2026-12-09')).toBe(true);
    expect(isEditableDay('2026-12-08', '2026-12-09')).toBe(true);
    expect(isEditableDay('2026-12-07', '2026-12-09')).toBe(false);
    expect(isEditableDay('2026-12-10', '2026-12-09')).toBe(false);
  });

  it('names a day for the switcher', () => {
    expect(dayLabel('2026-12-04')).toBe('Fri 4 Dec');
    expect(weekdayLabel('2026-12-03')).toBe('Thu');
  });
});

describe('the list', () => {
  it('shows other people by name and leaves mine to the form', () => {
    const list = othersByName([entry({ id: '1', name: 'Tom' }), entry({ id: '2', name: 'Mei', mine: true }), entry({ id: '3', name: 'Asha' })]);
    expect(list.map(e => e.name)).toEqual(['Asha', 'Tom']);
  });

  it('lists who has not written, by name, and nobody when everyone has', () => {
    const expected = [{ id: 'u1', name: 'Tom' }, { id: 'u2', name: 'Mei' }, { id: 'u3', name: 'Asha' }];
    expect(notWrittenYet(expected, [entry({ userId: 'u3' })])).toEqual(['Mei', 'Tom']);
    expect(notWrittenYet(expected, expected.map(p => entry({ userId: p.id })))).toEqual([]);
    expect(notWrittenYet([], [])).toEqual([]);
  });
});

describe('a draft', () => {
  it('is refused when empty or only spaces, and when a field is too long, and accepted with one field', () => {
    expect(draftProblem(emptyDraft())).toMatch(/at least one/);
    expect(draftProblem({ done: '  ', doing: '\n', blockers: '' })).toMatch(/at least one/);
    expect(draftProblem({ done: 'x'.repeat(NOTE_MAX + 1), doing: '', blockers: '' })).toMatch(/at most 2000/);
    expect(draftProblem({ done: 'x'.repeat(NOTE_MAX), doing: '', blockers: '' })).toBe('');
    expect(draftProblem({ done: '', doing: '', blockers: 'VPN' })).toBe('');
  });

  it('is trimmed, compared and made from an entry', () => {
    expect(trimDraft({ done: ' a ', doing: '', blockers: 'b\n' })).toEqual({ done: 'a', doing: '', blockers: 'b' });
    expect(draftOf(undefined)).toEqual(emptyDraft());
    expect(draftOf(entry({ done: 'x', doing: 'y', blockers: 'z' }))).toEqual({ done: 'x', doing: 'y', blockers: 'z' });
    expect(sameDraft(emptyDraft(), emptyDraft())).toBe(true);
    expect(sameDraft(emptyDraft(), { ...emptyDraft(), doing: 'x' })).toBe(false);
  });
});

describe('a status as a person reads it', () => {
  it('keeps the name of a known status and makes any other id readable, never raw lowercase', () => {
    expect(readableStatus('inprogress')).toBe('In Progress');
    expect(readableStatus('todo')).toBe('To Do');
    expect(readableStatus('review')).toBe('Review');
    expect(readableStatus('in-review')).toBe('In review');
    expect(readableStatus('ready_for_qa')).toBe('Ready for qa');
  });

  it('copes with an empty id', () => {
    expect(readableStatus('')).toBe('');
    expect(readableStatus('--')).toBe('--');
  });
});

describe('notesOpenTo', () => {
  it('opens every scope to a member, and to a Guest only a space, a project or a sprint of one space', () => {
    expect(notesOpenTo('member', { type: 'org', id: '' })).toBe(true);
    expect(notesOpenTo(null, { type: 'org', id: '' })).toBe(true);
    expect(notesOpenTo('guest', { type: 'space', id: 'space:6' })).toBe(true);
    expect(notesOpenTo('guest', { type: 'project', id: 'project:p1' })).toBe(true);
    expect(notesOpenTo('guest', { type: 'sprint', id: 'sprint:2026-11:6' })).toBe(true);
  });

  it('error: refuses a Guest the organisation notes and a sprint for all spaces', () => {
    expect(notesOpenTo('guest', { type: 'org', id: '' })).toBe(false);
    expect(notesOpenTo('guest', { type: 'sprint', id: 'sprint:2026-11:all' })).toBe(false);
  });
});
