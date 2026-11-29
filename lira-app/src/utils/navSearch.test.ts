import { describe, expect, it } from 'vitest';
import type { Issue } from '../types/issue';
import type { Space } from '../types/space';
import { groupBySpaceName, searchIssues, spacesById, stepIndex } from './navSearch';

const issue = (key: string, title: string, spaceId: number, labels?: string[]) => ({ key, title, spaceId, labels }) as unknown as Issue;
const contains = (q: string, text: string) => text.toLowerCase().includes(q.toLowerCase());

describe('searchIssues', () => {
  const all = [issue('A-1', 'Login page', 1), issue('A-2', 'Billing', 1, ['payments']), issue('B-1', 'Other', 2)];

  it('finds a ticket by key, title or label', () => {
    expect(searchIssues(all, 'a-1', contains).map(i => i.key)).toEqual(['A-1']);
    expect(searchIssues(all, 'login', contains).map(i => i.key)).toEqual(['A-1']);
    expect(searchIssues(all, 'pay', contains).map(i => i.key)).toEqual(['A-2']);
  });

  it('returns nothing for blank text', () => {
    expect(searchIssues(all, '   ', contains)).toEqual([]);
  });

  it('keeps at most 10 results', () => {
    const many = Array.from({ length: 25 }, (_, n) => issue(`K-${n}`, 'same', 1));
    expect(searchIssues(many, 'same', contains)).toHaveLength(10);
  });
});

describe('groupBySpaceName', () => {
  it('groups under the space name and uses Other for an unknown space', () => {
    const spaces = { 1: { id: 1, name: 'Alpha' } as Space };
    const grouped = groupBySpaceName([issue('A-1', 'x', 1), issue('B-1', 'y', 9), issue('A-2', 'z', 1)], spaces);
    expect(Object.keys(grouped)).toEqual(['Alpha', 'Other']);
    expect(grouped.Alpha.map(i => i.key)).toEqual(['A-1', 'A-2']);
  });
});

describe('spacesById', () => {
  it('maps spaces by id and skips one without an id', () => {
    const map = spacesById([{ id: 3, name: 'C' } as Space, { name: 'none' } as Space]);
    expect(Object.keys(map)).toEqual(['3']);
    expect(map[3].name).toBe('C');
  });
});

describe('stepIndex', () => {
  it('wraps from the last result to the first and back', () => {
    expect(stepIndex(2, 3, 1)).toBe(0);
    expect(stepIndex(0, 3, -1)).toBe(2);
    expect(stepIndex(1, 3, 1)).toBe(2);
  });
});
