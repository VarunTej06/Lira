import type { Issue } from '../types/issue';
import type { PeopleData } from './peopleStore';

export interface AssigneeOption { value: string; label: string }

export const UNASSIGNED = 'none';
const TEAM = 'team:';
const PERSON = 'person:';

/** Tickets keep the assignee's display name, so a name is how a ticket is matched to a person or a team member. */
const nameOf = (i: Issue): string => (i.assignee ?? '').trim();

const rank = (id: string, first: readonly string[]): number => { const n = first.indexOf(id); return n < 0 ? first.length : n; };

/** Teams first (those in `teamIdsFirst` ahead of the rest), then every person (the directory plus any name found on the tickets, so older tickets stay filterable), then Unassigned. */
export function assigneeOptions(issues: readonly Issue[], people: PeopleData, teamIdsFirst: readonly string[] = []): AssigneeOption[] {
  const names = new Set(Object.values(people.directory).map(p => p.name.trim()).filter(Boolean));
  for (const i of issues) if (nameOf(i)) names.add(nameOf(i));
  return [
    ...[...people.teams].sort((a, b) => rank(a.id, teamIdsFirst) - rank(b.id, teamIdsFirst)).map(t => ({ value: TEAM + t.id, label: `Team: ${t.name}` })),
    ...[...names].sort((a, b) => a.localeCompare(b)).map(n => ({ value: PERSON + n, label: n })),
    { value: UNASSIGNED, label: 'Unassigned' },
  ];
}

/** The names of a team's members; an id that is not a team has none. */
export function teamMemberNames(teamId: string, people: PeopleData): Set<string> {
  const team = people.teams.find(t => t.id === teamId);
  return new Set((team?.memberKeys ?? []).map(k => people.directory[k]?.name.trim()).filter((n): n is string => !!n));
}

/** A ticket passes when its assignee is a chosen person or a member of a chosen team, or when it has none and Unassigned is chosen. Nothing chosen = no filter. */
export function matchesAssignees(issue: Issue, selected: readonly string[], people: PeopleData): boolean {
  if (selected.length === 0) return true;
  const name = nameOf(issue);
  if (!name) return selected.includes(UNASSIGNED);
  return selected.some(s => (s.startsWith(PERSON) ? s.slice(PERSON.length) === name : s.startsWith(TEAM) && teamMemberNames(s.slice(TEAM.length), people).has(name)));
}
