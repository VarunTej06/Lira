import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Comment } from '../../types/issue';
import { setSignedInUser } from '../../utils/hostedOrg';
import { saveProfile } from '../../utils/userPrefs';
import { isOwnComment } from './commentUtils';

const edition = vi.hoisted(() => ({ hosted: true }));
vi.mock('../../utils/edition', () => ({ isHosted: () => edition.hosted }));

const comment = (over: Partial<Comment>): Comment => ({ id: 'c', author: 'Sam Lee', authorInitials: 'SL', content: '', createdAt: new Date(), ...over });

beforeEach(() => { localStorage.clear(); saveProfile({ name: 'Sam Lee', email: 's@x.io', initials: 'SL', role: 'Dev' }); setSignedInUser('u-1'); });
afterEach(() => { edition.hosted = true; setSignedInUser(null); });

describe('isOwnComment in the hosted edition', () => {
  it('is true for a comment with my account id', () => {
    expect(isOwnComment(comment({ authorId: 'u-1' }))).toBe(true);
  });

  it('is false for someone else with the same name and initials, which is the case the old rule got wrong', () => {
    expect(isOwnComment(comment({ authorId: 'u-2' }))).toBe(false);
    expect(isOwnComment(comment({ authorId: 'u-2' }), true)).toBe(false);
  });

  it('a comment with no recorded author is editable only by someone who manages the space, whatever its name says', () => {
    expect(isOwnComment(comment({}))).toBe(false);
    expect(isOwnComment(comment({}), true)).toBe(true);
  });

  it('is false for everything when nobody is signed in', () => {
    setSignedInUser(null);
    expect(isOwnComment(comment({ authorId: 'u-1' }))).toBe(false);
  });
});

describe('isOwnComment in the local edition', () => {
  it('still matches on name or initials and ignores the account id', () => {
    edition.hosted = false;
    expect(isOwnComment(comment({ authorId: 'u-2' }))).toBe(true);
    expect(isOwnComment(comment({ author: 'Alex Morgan', authorInitials: 'AM' }))).toBe(false);
    expect(isOwnComment(comment({ author: '', authorInitials: '' }), true)).toBe(false);
  });
});
