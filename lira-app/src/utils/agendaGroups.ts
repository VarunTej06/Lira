import type { Issue } from '../types/issue';
import {
  NO_ASSIGNEE_KEY, agendaBody, buildAgenda, callNotesHeader, defaultName, notesBlock, personKey, ticketLine,
  type Agenda, type TeamMember,
} from './standupUtils';
import { standupPeople } from './standupPeople';

export type Grouping = 'space' | 'person' | 'status';

/** The order the groupings nest in, whichever are switched on: space, then person, then status. */
export const GROUPINGS: readonly Grouping[] = ['space', 'person', 'status'];
export const GROUPING_LABEL: Record<Grouping, string> = { space: 'By space', person: 'By person', status: 'By status' };

/** Switches one grouping on or off. The last one on stays on, so the agenda always has a shape. */
export function toggleGrouping(on: readonly Grouping[], g: Grouping): Grouping[] {
  if (!on.includes(g)) return GROUPINGS.filter(x => x === g || on.includes(x));
  return on.length === 1 ? [...on] : on.filter(x => x !== g);
}

/** The tickets of the chosen spaces; no space chosen means all of them. */
export function filterBySpaces(issues: Issue[], spaceIds: readonly number[]): Issue[] {
  return spaceIds.length === 0 ? issues : issues.filter(i => i.spaceId !== undefined && spaceIds.includes(i.spaceId));
}

export interface SpaceChoice { value: string; label: string }

/** The spaces that have a ticket in the call, by name, for the filter. A space whose name is not known is listed by its number. */
export function spaceChoices(issues: Issue[], names: ReadonlyMap<number, string>): SpaceChoice[] {
  const ids = new Set(issues.flatMap(i => (i.spaceId === undefined ? [] : [i.spaceId])));
  return [...ids].map(id => ({ value: String(id), label: names.get(id) ?? `Space ${id}` })).sort((a, b) => a.label.localeCompare(b.label));
}

export interface AgendaGroup {
  id: string;
  kind: 'space' | 'person';
  title: string;
  issues: Issue[];
  agenda: Agenda;
  /** The row of a person group, as the "by person" card shows it. */
  person?: ReturnType<typeof standupPeople>[number];
  children: AgendaGroup[];
}

interface Context { everything: Issue[]; dir: Record<string, TeamMember>; names: ReadonlyMap<number, string> }
const NO_SPACE = 'none';

function partition(issues: Issue[], keyOf: (i: Issue) => string): Map<string, Issue[]> {
  const out = new Map<string, Issue[]>();
  for (const i of issues) out.set(keyOf(i), [...(out.get(keyOf(i)) ?? []), i]);
  return out;
}

const spaceKey = (i: Issue) => (i.spaceId === undefined ? NO_SPACE : String(i.spaceId));
const personOf = (i: Issue) => personKey(i) ?? NO_ASSIGNEE_KEY;
/** Named things alphabetically, the "nobody" bucket last. */
function sortBuckets(keys: string[], last: string, title: (k: string) => string): string[] {
  const named = keys.filter(k => k !== last).sort((a, b) => title(a).localeCompare(title(b)));
  return keys.includes(last) ? [...named, last] : named;
}

const spaceTitle = (k: string, names: ReadonlyMap<number, string>) => (k === NO_SPACE ? 'No space' : names.get(Number(k)) ?? `Space ${k}`);
const personTitle = (k: string, dir: Record<string, TeamMember>) => (k === NO_ASSIGNEE_KEY ? 'Unassigned' : dir[k]?.name || defaultName(k));

function build(issues: Issue[], levels: readonly ('space' | 'person')[], ctx: Context, path: string): AgendaGroup[] {
  const [level, ...rest] = levels;
  if (!level) return [];
  const bySpace = level === 'space';
  const title = (k: string) => (bySpace ? spaceTitle(k, ctx.names) : personTitle(k, ctx.dir));
  const buckets = partition(issues, bySpace ? spaceKey : personOf);
  return sortBuckets([...buckets.keys()], bySpace ? NO_SPACE : NO_ASSIGNEE_KEY, title).map(k => {
    const list = buckets.get(k) ?? [];
    const agenda = buildAgenda(list, ctx.everything);
    const id = `${path}/${level}:${k}`;
    return {
      id, kind: level, title: title(k), issues: list, agenda, children: build(list, rest, ctx, id),
      person: bySpace ? undefined : standupPeople(list, agenda, ctx.dir)[0],
    };
  });
}

/** The agenda cut into nested groups by space and by person (status is how a group is shown, not a cut). No space or person grouping: no groups. */
export function agendaGroups(issues: Issue[], everything: Issue[], dir: Record<string, TeamMember>, names: ReadonlyMap<number, string>, on: readonly Grouping[]): AgendaGroup[] {
  const levels = GROUPINGS.filter((g): g is 'space' | 'person' => g !== 'status' && on.includes(g));
  return build(issues, levels, { everything, dir, names }, '');
}

function groupLines(g: AgendaGroup, statusOn: boolean, depth: number): string[] {
  const pad = '  '.repeat(depth);
  let body: string[];
  if (g.children.length > 0) body = g.children.flatMap(c => groupLines(c, statusOn, depth + 1));
  else if (statusOn) body = agendaBody(g.agenda).filter(Boolean);
  else body = [`${g.issues.map(ticketLine).join('\n')}\n`];
  return [`${pad}${g.title} (${g.issues.length})\n`, ...body];
}

/** The call notes for a grouped agenda: a heading per group, and under the last one its status blocks or its tickets. */
export function groupedAgendaText(scopeName: string, groups: AgendaGroup[], statusOn: boolean, notes: string): string {
  return [callNotesHeader(scopeName), ...groups.flatMap(g => groupLines(g, statusOn, 0)), notesBlock(notes)].filter(Boolean).join('\n');
}
