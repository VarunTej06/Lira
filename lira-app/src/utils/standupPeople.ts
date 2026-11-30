import type { Issue } from '../types/issue';
import type { Team } from './peopleSchema';
import { NO_ASSIGNEE_KEY, defaultName, personKey, type buildAgenda, type TeamMember } from './standupUtils';

type Agenda = ReturnType<typeof buildAgenda>;

const isStatus = (i: Issue, status: string) => i.status?.toLowerCase() === status;

function personRow(key: string, name: string, mine: Issue[], done: Issue[], blocked: Agenda['blocked'], stale: Agenda['needsUpdate']) {
  return {
    key, name, done, blocked, stale,
    doing: mine.filter(i => isStatus(i, 'inprogress')),
    next: mine.filter(i => isStatus(i, 'todo')),
    backlog: mine.filter(i => isStatus(i, 'backlog')),
  };
}

/** The "by person" view: what each person did, is doing and does next, then a row for tickets nobody owns. */
export function standupPeople(scoped: Issue[], agenda: Agenda, dir: Record<string, TeamMember>) {
  const keys = Array.from(new Set(scoped.map(personKey).filter((k): k is string => !!k))).sort();
  const rows = keys.map(k => personRow(
    k, dir[k]?.name || defaultName(k), scoped.filter(i => personKey(i) === k),
    agenda.doneRecently.filter(i => personKey(i) === k), agenda.blocked.filter(b => personKey(b.issue) === k), agenda.needsUpdate.filter(n => personKey(n.issue) === k),
  ));
  if (agenda.unassigned.length) rows.push(personRow(NO_ASSIGNEE_KEY, 'Unassigned', agenda.unassigned, [], [], agenda.needsUpdate.filter(n => !personKey(n.issue))));
  return rows;
}

/** People from the tickets plus those added by hand, each once (the first one wins). */
export function mergeMembers(fromTickets: TeamMember[], manual: TeamMember[]): TeamMember[] {
  const seen = new Set<string>();
  return [...fromTickets, ...manual].filter(m => {
    if (seen.has(m.key)) return false;
    seen.add(m.key);
    return true;
  });
}

export interface AddChoice { value: string; label: string }
export const TEAM_CHOICE = 'team:';
export const PERSON_CHOICE = 'person:';

/** What can still be added to a call: the teams not linked yet (first), then the saved people who are not on it. */
export function addChoices(allTeams: readonly Team[], linked: readonly Team[], dir: Record<string, TeamMember>, members: readonly TeamMember[]): AddChoice[] {
  const linkedIds = new Set(linked.map(t => t.id));
  const listed = new Set(members.map(m => m.key));
  const label = (m: TeamMember) => m.name || m.email || m.key;
  return [
    ...allTeams.filter(t => !linkedIds.has(t.id)).map(t => ({ value: TEAM_CHOICE + t.id, label: `Team: ${t.name}` })),
    ...Object.values(dir).filter(m => !listed.has(m.key)).sort((a, b) => label(a).localeCompare(label(b))).map(m => ({ value: PERSON_CHOICE + m.key, label: label(m) })),
  ];
}
