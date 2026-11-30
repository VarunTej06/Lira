import { describe, expect, it } from 'vitest';
import { makeIssue } from '../test/factories';
import { must } from './must';
import type { TeamMember } from './standupUtils';
import { agendaGroups, filterBySpaces, groupedAgendaText, spaceChoices, toggleGrouping } from './agendaGroups';

const dir: Record<string, TeamMember> = { AR: { key: 'AR', name: 'Asha Rao', email: '' }, BL: { key: 'BL', name: 'Ben Lee', email: '' } };
const names = new Map([[1, 'Alpha'], [2, 'Beta']]);
const fresh = { updatedAt: new Date(), createdAt: new Date() };
const tickets = [
  makeIssue({ id: 1, key: 'A-1', spaceId: 1, assigneeInitials: 'AR', status: 'inprogress', ...fresh }),
  makeIssue({ id: 2, key: 'A-2', spaceId: 1, assigneeInitials: 'BL', status: 'todo', ...fresh }),
  makeIssue({ id: 3, key: 'B-3', spaceId: 2, assigneeInitials: 'AR', status: 'todo', ...fresh }),
  makeIssue({ id: 4, key: 'B-4', spaceId: 2, status: 'backlog', ...fresh }),
];
const keys = (g: { issues: { key: string }[] }) => g.issues.map(i => i.key);
const groups = (on: Parameters<typeof agendaGroups>[4], list = tickets) => agendaGroups(list, list, dir, names, on);

describe('switching the groupings on and off', () => {
  it('switches one on, keeping the fixed order of space, person, status', () => {
    expect(toggleGrouping(['status'], 'space')).toEqual(['space', 'status']);
    expect(toggleGrouping(['space', 'status'], 'person')).toEqual(['space', 'person', 'status']);
  });
  it('switches one off while another stays on', () => {
    expect(toggleGrouping(['space', 'person', 'status'], 'person')).toEqual(['space', 'status']);
  });
  it('edge case: refuses to switch off the last one', () => {
    expect(toggleGrouping(['person'], 'person')).toEqual(['person']);
  });
});

describe('filtering the call by space', () => {
  it('keeps the tickets of the chosen spaces', () => {
    expect(filterBySpaces(tickets, [2]).map(i => i.key)).toEqual(['B-3', 'B-4']);
  });
  it('edge case: nothing chosen means every space, and a ticket with no space is left out once one is chosen', () => {
    const loose = makeIssue({ id: 9, key: 'X-9', spaceId: undefined });
    expect(filterBySpaces([...tickets, loose], [])).toHaveLength(5);
    expect(filterBySpaces([...tickets, loose], [1]).map(i => i.key)).toEqual(['A-1', 'A-2']);
  });
  it('lists the spaces that have tickets, by name, and a space with an unknown name by its number', () => {
    expect(spaceChoices([...tickets, makeIssue({ id: 8, spaceId: 7 })], names)).toEqual([
      { value: '1', label: 'Alpha' }, { value: '2', label: 'Beta' }, { value: '7', label: 'Space 7' },
    ]);
  });
  it('edge case: lists no spaces when there are no tickets', () => {
    expect(spaceChoices([], names)).toEqual([]);
  });
});

describe('cutting the agenda into groups', () => {
  it('edge case: has no groups with only By status on, so the agenda looks as it always did', () => {
    expect(groups(['status'])).toEqual([]);
  });
  it('groups by space alone', () => {
    const g = groups(['space']);
    expect(g.map(x => [x.title, keys(x)])).toEqual([['Alpha', ['A-1', 'A-2']], ['Beta', ['B-3', 'B-4']]]);
    expect(g.every(x => x.children.length === 0)).toBe(true);
  });
  it('groups by person alone, with the unassigned tickets last and a card row for each person', () => {
    const g = groups(['person']);
    expect(g.map(x => x.title)).toEqual(['Asha Rao', 'Ben Lee', 'Unassigned']);
    expect(g.map(x => x.person?.name)).toEqual(['Asha Rao', 'Ben Lee', 'Unassigned']);
    expect(keys(must(g[0]))).toEqual(['A-1', 'B-3']);
  });
  it('nests person under space, whatever the order the groupings were switched on in', () => {
    const g = groups(['space', 'person', 'status']);
    expect(g.map(x => x.title)).toEqual(['Alpha', 'Beta']);
    expect(must(g[1]).children.map(x => [x.title, keys(x)])).toEqual([['Asha Rao', ['B-3']], ['Unassigned', ['B-4']]]);
  });
  it('edge case: puts a ticket with no space in a last group called No space', () => {
    const list = [...tickets, makeIssue({ id: 5, key: 'N-5', spaceId: undefined, ...fresh })];
    expect(groups(['space'], list).map(x => x.title)).toEqual(['Alpha', 'Beta', 'No space']);
  });
  it('edge case: has no groups for no tickets', () => {
    expect(groups(['space', 'person'], [])).toEqual([]);
  });
  it('gives each group its own agenda', () => {
    const alpha = must(groups(['space'])[0]);
    expect(alpha.agenda.inProgress.map(i => i.key)).toEqual(['A-1']);
    expect(alpha.agenda.upNext.map(i => i.key)).toEqual(['A-2']);
  });
});

describe('the call notes of a grouped agenda', () => {
  it('writes a heading per group and the status blocks under it', () => {
    const text = groupedAgendaText('Q', groups(['space', 'status']), true, 'Ship it');
    expect(text).toContain('Alpha (2)');
    expect(text).toContain('  - A-1 Ticket');
    expect(text.indexOf('Alpha (2)')).toBeLessThan(text.indexOf('Beta (2)'));
    expect(text).toContain('Notes:\nShip it');
  });
  it('nests the headings and lists plain tickets when status is off', () => {
    const text = groupedAgendaText('Q', groups(['space', 'person']), false, '');
    expect(text).toContain('  Asha Rao (1)');
    expect(text).toContain('  - B-3 ');
    expect(text).not.toContain('Notes:');
  });
  it('edge case: gives only the header when there is nothing to list', () => {
    expect(groupedAgendaText('Empty', [], true, '')).toMatch(/^Call notes: Empty/);
  });
});
