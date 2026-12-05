import { describe, expect, it } from 'vitest';
import { resolveAssignee, unmatchedNames } from './assigneeIds';

const people = [{ userId: 'u1', name: 'Asha Rao' }, { userId: 'u2', name: 'Sam Lee' }, { userId: 'u3', name: 'Sam Lee' }];

describe('resolving an assignee name to a user id', () => {
  it('finds the one person with that name, ignoring case and spaces around it', () => {
    expect(resolveAssignee(' asha rao ', people)).toEqual({ ok: true, id: 'u1' });
  });
  it('unassigns for an empty or missing name', () => {
    expect(resolveAssignee('', people)).toEqual({ ok: true, id: null });
    expect(resolveAssignee(undefined, people)).toEqual({ ok: true, id: null });
  });
  it('edge case: refuses a name nobody has, with a clear message', () => {
    expect(resolveAssignee('Zed Poe', people)).toEqual({ ok: false, message: "Zed Poe can't be given tickets in this space." });
  });
  it('edge case: refuses a name two people share instead of guessing', () => {
    expect(resolveAssignee('Sam Lee', people)).toEqual({ ok: false, message: 'Two people are called Sam Lee: choose them from the list.' });
  });
  it('edge case: refuses everything when the list is empty', () => {
    expect(resolveAssignee('Asha Rao', []).ok).toBe(false);
  });
});

describe('listing the names that cannot be matched', () => {
  it('lists each unmatched name once and skips empty ones and matched ones', () => {
    expect(unmatchedNames(['Asha Rao', 'Zed', 'Zed ', undefined, '', 'Sam Lee'], people)).toEqual(['Zed', 'Sam Lee']);
  });
  it('edge case: returns nothing for no names', () => {
    expect(unmatchedNames([], people)).toEqual([]);
  });
});
