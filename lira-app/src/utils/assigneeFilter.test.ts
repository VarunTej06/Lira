import { describe, expect, it } from 'vitest';
import type { PeopleData } from './peopleStore';
import { makeIssue } from '../test/factories';
import { assigneeOptions, matchesAssignees, teamMemberNames, UNASSIGNED } from './assigneeFilter';

const PEOPLE: PeopleData = {
  directory: {
    asha: { key: 'asha', name: 'Asha Rao', email: 'asha@example.com' },
    ben: { key: 'ben', name: 'Ben Cole', email: 'ben@example.com' },
    cy: { key: 'cy', name: 'Cy Dunn', email: 'cy@example.com' },
  },
  teams: [
    { id: 't1', name: 'Platform', memberKeys: ['asha', 'ben'] },
    { id: 't2', name: 'Empty', memberKeys: [] },
  ],
};
const NOBODY: PeopleData = { directory: {}, teams: [] };
const by = (assignee?: string) => makeIssue({ assignee });

describe('assigneeOptions', () => {
  it('lists teams first, then people, then Unassigned', () => {
    expect(assigneeOptions([], PEOPLE)).toEqual([
      { value: 'team:t1', label: 'Team: Platform' },
      { value: 'team:t2', label: 'Team: Empty' },
      { value: 'person:Asha Rao', label: 'Asha Rao' },
      { value: 'person:Ben Cole', label: 'Ben Cole' },
      { value: 'person:Cy Dunn', label: 'Cy Dunn' },
      { value: 'none', label: 'Unassigned' },
    ]);
  });

  it('puts the teams linked to the scope first, in that order, and keeps the others after them', () => {
    const three: PeopleData = { ...PEOPLE, teams: [...PEOPLE.teams, { id: 't3', name: 'Design', memberKeys: [] }] };
    expect(assigneeOptions([], three, ['t3', 't2']).filter(o => o.value.startsWith('team:')).map(o => o.value)).toEqual(['team:t3', 'team:t2', 'team:t1']);
  });

  it('edge case: an id that is not a team in the ordering changes nothing', () => {
    expect(assigneeOptions([], PEOPLE, ['gone']).map(o => o.value)).toEqual(assigneeOptions([], PEOPLE).map(o => o.value));
  });

  it('edge case: adds a name found only on a ticket once, and works with no teams (hosted)', () => {
    const options = assigneeOptions([by('Old Hand'), by('Old Hand'), by('Asha Rao'), by(undefined)], NOBODY);
    expect(options.map(o => o.label)).toEqual(['Asha Rao', 'Old Hand', 'Unassigned']);
  });

  it('edge case: a blank assignee name is not offered as a person', () => {
    expect(assigneeOptions([by('   ')], NOBODY)).toEqual([{ value: 'none', label: 'Unassigned' }]);
  });
});

describe('matchesAssignees', () => {
  it('edge case: an empty selection lets every ticket through, assigned or not', () => {
    expect(matchesAssignees(by('Asha Rao'), [], PEOPLE)).toBe(true);
    expect(matchesAssignees(by(undefined), [], PEOPLE)).toBe(true);
  });

  it('matches a chosen person by name', () => {
    expect(matchesAssignees(by('Asha Rao'), ['person:Asha Rao'], PEOPLE)).toBe(true);
    expect(matchesAssignees(by('Ben Cole'), ['person:Asha Rao'], PEOPLE)).toBe(false);
  });

  it('matches a member of a chosen team, and not someone outside it', () => {
    expect(matchesAssignees(by('Ben Cole'), ['team:t1'], PEOPLE)).toBe(true);
    expect(matchesAssignees(by('Cy Dunn'), ['team:t1'], PEOPLE)).toBe(false);
  });

  it('matches any of several choices', () => {
    expect(matchesAssignees(by('Cy Dunn'), ['team:t1', 'person:Cy Dunn'], PEOPLE)).toBe(true);
  });

  it('matches an unassigned ticket only when Unassigned is chosen', () => {
    expect(matchesAssignees(by(undefined), [UNASSIGNED], PEOPLE)).toBe(true);
    expect(matchesAssignees(by(''), [UNASSIGNED], PEOPLE)).toBe(true);
    expect(matchesAssignees(by(undefined), ['person:Asha Rao', 'team:t1'], PEOPLE)).toBe(false);
    expect(matchesAssignees(by('Asha Rao'), [UNASSIGNED], PEOPLE)).toBe(false);
  });

  it('error: a team id that does not exist matches nothing', () => {
    expect(matchesAssignees(by('Asha Rao'), ['team:gone'], PEOPLE)).toBe(false);
  });

  it('edge case: a team with no members matches nothing', () => {
    expect(matchesAssignees(by('Asha Rao'), ['team:t2'], PEOPLE)).toBe(false);
  });

  it('edge case: a ticket whose assignee is not in the directory still matches by name, but not by team', () => {
    expect(matchesAssignees(by('Old Hand'), ['person:Old Hand'], PEOPLE)).toBe(true);
    expect(matchesAssignees(by('Old Hand'), ['team:t1'], PEOPLE)).toBe(false);
  });

  it('edge case: a removed person drops out of the team but their tickets stay filterable by name', () => {
    const afterRemoval: PeopleData = { directory: { ben: PEOPLE.directory.ben }, teams: [{ id: 't1', name: 'Platform', memberKeys: ['ben'] }] };
    expect(matchesAssignees(by('Asha Rao'), ['team:t1'], afterRemoval)).toBe(false);
    expect(matchesAssignees(by('Asha Rao'), ['person:Asha Rao'], afterRemoval)).toBe(true);
  });

  it('error: an unknown kind of choice matches nothing', () => {
    expect(matchesAssignees(by('Asha Rao'), ['nonsense'], PEOPLE)).toBe(false);
  });
});

describe('teamMemberNames', () => {
  it('lists the names of the members and skips keys that left the directory', () => {
    const names = teamMemberNames('t1', { ...PEOPLE, teams: [{ id: 't1', name: 'Platform', memberKeys: ['asha', 'ghost'] }] });
    expect([...names]).toEqual(['Asha Rao']);
  });

  it('error: an unknown team has no names', () => {
    expect(teamMemberNames('gone', PEOPLE).size).toBe(0);
  });
});
