import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeIssue } from '../test/factories';
import { setSignedInUser } from './hostedOrg';
import { ticketCountsOf } from './projectIssues';
import { saveProfile } from './userPrefs';

vi.mock('./edition', () => ({ isHosted: () => true }));

beforeEach(() => { localStorage.clear(); saveProfile({ name: 'Sam Lee', email: 's@x.io', initials: 'SL', role: 'Dev' }); setSignedInUser('u-1'); });
afterEach(() => setSignedInUser(null));

describe('my tasks of a project in the hosted edition', () => {
  it('counts the tickets assigned to the signed-in account, not tickets of anyone called VY or Varun', () => {
    const mine = makeIssue({ id: 1, assigneeId: 'u-1', assignee: 'Sam Lee' });
    const theirs = makeIssue({ id: 2, assigneeId: 'u-2', assignee: 'Varun Tej', assigneeInitials: 'VY' });
    expect(ticketCountsOf([mine, theirs]).my_tasks).toBe(1);
  });
});
