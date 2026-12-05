import type { Issue, IssueType } from '../types/issue';
import type { Project } from '../types/project';
import type { Space } from '../types/space';
import { spacePath } from '../routes';
import { sprintName } from './sprintUtils';
import { must } from './must';

export type CommandGroup = 'Go to' | 'Spaces' | 'Projects' | 'Sprints' | 'Tickets' | 'Actions';
export const GROUP_ORDER: readonly CommandGroup[] = ['Go to', 'Spaces', 'Projects', 'Sprints', 'Tickets', 'Actions'];

export interface Command { id: string; group: CommandGroup; label: string; detail?: string; keywords?: string; run: () => void }

/**
 * How well one word matches some text: 0 for no match, more for a text whose first word it is (a ticket key typed in full), a text that starts
 * with it, a whole word, a word that starts with it, then a text that contains it, then (for the visible label only) letters in order.
 */
function wordScore(text: string, word: string, fuzzy = false): number {
  const t = text.toLowerCase();
  const words = t.split(/\s+/);
  if (words[0] === word) return 110;
  if (t.startsWith(word)) return 100;
  if (words.includes(word)) return 90;
  if (t.split(/[\s\-_/:.]+/).some(w => w.startsWith(word))) return 80;
  if (t.includes(word)) return 60;
  if (!fuzzy || word.length < 3) return 0; // letters in order are a guess, so only the label that is on the screen is guessed at
  let at = 0;
  for (const ch of word) { at = t.indexOf(ch, at) + 1; if (at === 0) return 0; }
  return 20;
}

/** The score of a command for a search: every word must match somewhere (label, detail or keywords), and the label counts most. 0 means no match. */
export function scoreOf(command: Pick<Command, 'label' | 'detail' | 'keywords'> & { group?: CommandGroup }, query: string): number {
  const fuzzy = command.group !== 'Tickets'; // a long ticket title would match almost any word by chance
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 1;
  let total = 0;
  for (const w of words) {
    const best = Math.max(wordScore(command.label, w, fuzzy) * 2, wordScore(command.detail ?? '', w), wordScore(command.keywords ?? '', w));
    if (best === 0) return 0;
    total += best;
  }
  return total;
}

/** The commands that match, best first within each group, groups in a fixed order. With no search the first `perGroup` of each are listed. */
export function rank(commands: readonly Command[], query: string, perGroup = 8): Command[] {
  const searching = query.trim() !== '';
  const scored = commands.map((c, i) => ({ c, i, s: scoreOf(c, query) })).filter(x => x.s > 0);
  const out: Command[] = [];
  for (const group of GROUP_ORDER) {
    const list = scored.filter(x => x.c.group === group).sort((a, b) => (searching ? b.s - a.s : 0) || a.i - b.i);
    out.push(...list.slice(0, perGroup).map(x => x.c));
  }
  return out;
}

/** The pages. The hosted edition also has Settings, with its users, teams and calls. */
export function pageCommands(go: (path: string) => void, hosted: boolean): Command[] {
  const pages: [string, string, string][] = [
    ['For you', '/for-you', 'home start overview'], ['Projects', '/projects', ''], ['Sprints', '/sprints', 'iteration'], ['All tickets', '/tickets', 'work items issues'],
    ['Roadmaps', '/roadmaps', 'plan timeline'], ['Dashboards', '/dashboards', 'charts reports'], ['Storyboards', '/mindmaps', 'mind map storyboard brainstorm whiteboard sticky notes'], ['Story boxes', '/storyboxes', 'estimate points planning poker'],
    ['Filters', '/filters', 'search find'],
    ...(hosted ? [['Settings', '/settings', 'account security notifications'], ['Calls', '/settings/calls', 'stand-up meeting'], ['Users and teams', '/settings/users', 'people invite import permissions access']] as [string, string, string][] : []),
  ];
  return pages.map(([label, path, keywords]) => ({ id: `page:${path}`, group: 'Go to' as const, label, keywords, run: () => go(path) }));
}

export const spaceCommands = (spaces: readonly Space[], go: (path: string) => void): Command[] =>
  spaces.map(s => ({ id: `space:${s.id}`, group: 'Spaces' as const, label: s.name, detail: s.key, keywords: 'board space', run: () => go(spacePath(s.key)) }));

/** Tickets are listed only for a search, by key or title (the key counts as the label so an exact key is found first). */
export function ticketCommands(issues: readonly Issue[], query: string, open: (issue: Issue) => void): Command[] {
  if (query.trim() === '') return [];
  return issues.map(i => ({ id: `ticket:${i.id}`, group: 'Tickets' as const, label: `${i.key} ${i.title}`, detail: i.status, run: () => open(i) }));
}

export const actionCommands = (actions: { createTicket: () => void; createSpace: () => void }): Command[] => [
  { id: 'action:create-ticket', group: 'Actions', label: 'Create a ticket', keywords: 'new add issue task bug', run: actions.createTicket },
  { id: 'action:create-space', group: 'Actions', label: 'Create a space', keywords: 'new add board', run: actions.createSpace },
];

export const projectCommands = (projects: readonly Project[], go: (path: string) => void): Command[] =>
  projects.map(p => ({ id: `project:${p.id}`, group: 'Projects' as const, label: p.name, detail: p.key, keywords: 'project', run: () => go(`/projects/${encodeURIComponent(p.id)}`) }));

export const sprintCommands = (keys: readonly string[], go: (path: string) => void, nameOf: (key: string) => string = sprintName): Command[] =>
  keys.map(key => ({ id: `sprint:${key}`, group: 'Sprints' as const, label: nameOf(key), detail: key, keywords: 'sprint iteration', run: () => go(`/sprints/${key}`) }));

const CREATE = /^\s*(?:create|new|add)\s+(?:an?\s+)?(task|bug|epic|subtask)(?:\s+in)?(?:\s+(\S+))?\s*$/i;
const MAX_CREATE_SPACES = 5;

/** "create bug in CERT", "new task cert", "add an epic": the type and what was typed of the space key (maybe nothing), or null. */
export function parseCreate(query: string): { type: IssueType; spaceKey: string } | null {
  const m = CREATE.exec(query);
  return m ? { type: m[1].toLowerCase() as IssueType, spaceKey: m[2] ?? '' } : null;
}

/** For a typed "create <type> in <key>": one action per space whose key starts with it (the exact key first), to open the Create dialog there. */
export function createCommands(query: string, spaces: readonly Space[], create: (type: IssueType, spaceId: number) => void): Command[] {
  const parsed = parseCreate(query);
  if (!parsed) return [];
  const typed = parsed.spaceKey.toUpperCase();
  const matching = spaces.filter(s => s.id !== undefined && s.key.toUpperCase().startsWith(typed));
  const exactFirst = [...matching.filter(s => s.key.toUpperCase() === typed), ...matching.filter(s => s.key.toUpperCase() !== typed)];
  return exactFirst.slice(0, MAX_CREATE_SPACES).map(s => ({
    id: `action:create-${parsed.type}-${s.id}`, group: 'Actions' as const, label: `Create a ${parsed.type} in ${s.key}`, detail: s.name, keywords: 'create new add',
    run: () => create(parsed.type, must(s.id)),
  }));
}
