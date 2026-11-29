import { describe, expect, it } from 'vitest';
import type { Issue } from '../types/issue';
import { filterCandidates } from './commonTicketFilter';

const t = (key: string, title: string, spaceId: number, type = 'task') => ({ key, title, spaceId, type }) as unknown as Issue;
const all = [t('B-10', 'Pay', 2), t('A-2', 'Login', 1, 'bug'), t('A-10', 'Logout', 1), t('B-1', 'Billing', 2, 'epic')];
const keys = (list: Issue[]) => list.map(i => i.key);

describe('filterCandidates', () => {
  it('lists the home space first, then orders keys by number', () => {
    expect(keys(filterCandidates(all, '', 'all', 1))).toEqual(['A-2', 'A-10', 'B-1', 'B-10']);
  });

  it('filters by type', () => {
    expect(keys(filterCandidates(all, '', 'bug', undefined))).toEqual(['A-2']);
  });

  it('matches the key or the title, ignoring case and spaces around the text', () => {
    expect(keys(filterCandidates(all, '  LOG ', 'all', undefined))).toEqual(['A-2', 'A-10']);
    expect(keys(filterCandidates(all, 'b-1', 'all', undefined))).toEqual(['B-1', 'B-10']);
  });

  it('keeps at most 100', () => {
    const many = Array.from({ length: 150 }, (_, n) => t(`K-${n}`, 'x', 1));
    expect(filterCandidates(many, '', 'all', 1)).toHaveLength(100);
  });
});
