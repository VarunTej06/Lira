import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Issue } from '../types/issue';
import { yourWorkLists } from './navYourWork';

const issue = (key: string, extra: Record<string, unknown> = {}) => ({ key, createdAt: '2026-01-01T00:00:00Z', ...extra }) as unknown as Issue;

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('yourWorkLists', () => {
  it('lists the most recently updated tickets first, at most eight', () => {
    const many = Array.from({ length: 12 }, (_, n) => issue(`K-${n}`, { updatedAt: `2026-02-${String(n + 1).padStart(2, '0')}T00:00:00Z` }));
    const { worked } = yourWorkLists(many);
    expect(worked).toHaveLength(8);
    expect(worked[0].key).toBe('K-11');
  });

  it('falls back to the creation time when a ticket was never updated', () => {
    const { worked } = yourWorkLists([issue('OLD'), issue('NEW', { createdAt: '2026-03-01T00:00:00Z' })]);
    expect(worked.map(i => i.key)).toEqual(['NEW', 'OLD']);
  });

  it('puts tickets assigned to a known spelling of the owner under assigned, and starred ones under starred', () => {
    const lists = yourWorkLists([issue('A', { assignee: 'Varun Tej' }), issue('B', { assignee: 'Someone else' }), issue('C', { isStarred: true })]);
    expect(lists.assigned.map(i => i.key)).toEqual(['A']);
    expect(lists.starred.map(i => i.key)).toEqual(['C']);
  });
});
