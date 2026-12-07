import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentUser, isMine } from './currentUser';
import { setSignedInUser } from './hostedOrg';
import { saveProfile } from './userPrefs';

const edition = vi.hoisted(() => ({ hosted: false }));
vi.mock('./edition', () => ({ isHosted: () => edition.hosted }));

describe('The person using Lira', () => {
  beforeEach(() => localStorage.clear());

  it('comes from the profile', () => {
    saveProfile({ name: 'Sam Lee', email: 's@x.io', initials: 'SL', role: 'Dev' });
    expect(currentUser()).toMatchObject({ name: 'Sam Lee', initials: 'SL' });
  });

  it('knows which tickets are mine: by initials, by name, or by the earlier spelling', () => {
    saveProfile({ name: 'Sam Lee', email: 's@x.io', initials: 'SL', role: 'Dev' });
    expect(isMine({ assigneeInitials: 'SL' })).toBe(true);
    expect(isMine({ assignee: 'Sam Lee' })).toBe(true);
    expect(isMine({ assignee: 'SL' })).toBe(true);
    expect(isMine({ assignee: 'Varun Tej' })).toBe(true);
    expect(isMine({ assignee: 'Priya Rao', assigneeInitials: 'PR' })).toBe(false);
    expect(isMine({})).toBe(false);
  });

  it('with no profile saved, the default person owns the tickets assigned to VY', () => {
    expect(isMine({ assigneeInitials: 'VY' })).toBe(true);
  });

  it('follows a changed profile: tickets of the old initials stop being mine', () => {
    saveProfile({ name: 'Sam Lee', email: 's@x.io', initials: 'SL', role: 'Dev' });
    expect(isMine({ assigneeInitials: 'VY' })).toBe(false);
  });
});

describe('Which tickets are mine in the hosted edition', () => {
  beforeEach(() => { localStorage.clear(); edition.hosted = true; setSignedInUser('u-1'); saveProfile({ name: 'Sam Lee', email: 's@x.io', initials: 'SL', role: 'Dev' }); });
  afterEach(() => { edition.hosted = false; setSignedInUser(null); });

  it('goes by the account id', () => {
    expect(isMine({ assigneeId: 'u-1', assignee: 'Someone Else' })).toBe(true);
  });

  it('is not fooled by another person with the same initials or a different id', () => {
    expect(isMine({ assigneeId: 'u-2', assignee: 'Sara Lane', assigneeInitials: 'SL' })).toBe(false);
    expect(isMine({ assigneeInitials: 'SL' })).toBe(false);
  });

  it('counts an older ticket with no id only when the full name is the same', () => {
    expect(isMine({ assignee: 'Sam Lee' })).toBe(true);
    expect(isMine({ assignee: 'Sam Long' })).toBe(false);
    expect(isMine({})).toBe(false);
  });
});
