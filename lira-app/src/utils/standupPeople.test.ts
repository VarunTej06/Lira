import { describe, expect, it } from 'vitest';
import { makeIssue } from '../test/factories';
import { buildAgenda } from './standupUtils';
import { mergeMembers, standupPeople } from './standupPeople';

describe('standupPeople', () => {
  const issues = [
    makeIssue({ key: 'A-1', status: 'inprogress', assignee: 'Sam', assigneeInitials: 'SA' }),
    makeIssue({ key: 'A-2', status: 'todo', assignee: 'Sam', assigneeInitials: 'SA' }),
    makeIssue({ key: 'A-3', status: 'backlog', assignee: 'Ana', assigneeInitials: 'AN' }),
    makeIssue({ key: 'A-4', status: 'todo', assignee: '', assigneeInitials: '' }),
  ];
  const agenda = buildAgenda(issues, issues);

  it('has one row per person, sorted by key, with their tickets split by status', () => {
    const rows = standupPeople(issues, agenda, {});
    expect(rows.map(r => r.key)).toEqual(['AN', 'SA', 'unassigned']);
    const sam = rows[1];
    expect(sam.doing.map(i => i.key)).toEqual(['A-1']);
    expect(sam.next.map(i => i.key)).toEqual(['A-2']);
    expect(rows[0].backlog.map(i => i.key)).toEqual(['A-3']);
  });
  it('uses the saved name from the directory', () => {
    const rows = standupPeople(issues, agenda, { SA: { key: 'SA', name: 'Sam Lee', email: '' } });
    expect(rows.find(r => r.key === 'SA')?.name).toBe('Sam Lee');
  });
  it('ends with an Unassigned row only when there are unassigned tickets', () => {
    expect(standupPeople(issues.slice(0, 3), buildAgenda(issues.slice(0, 3), issues), {}).some(r => r.key === 'unassigned')).toBe(false);
    expect(standupPeople(issues, agenda, {}).at(-1)?.name).toBe('Unassigned');
  });
});

describe('mergeMembers', () => {
  it('keeps the first of each key', () => {
    const a = { key: 'x', name: 'From ticket', email: '' };
    const b = { key: 'x', name: 'By hand', email: 'x@y.co' };
    const c = { key: 'y', name: 'Other', email: '' };
    expect(mergeMembers([a], [b, c])).toEqual([a, c]);
  });
});
