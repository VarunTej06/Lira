import { v4 as uuid } from 'uuid';
import { appStorage } from './appStorage';
import {
  DIRECTORY_KEY, MAX_TEAMS, SCOPE_PEOPLE_PREFIX, SCOPE_TEAMS_PREFIX, TEAMS_KEY,
  IdListSchema, checkEmail, checkName, parseDirectory, parseIdList, parseTeams, type Person, type Team,
} from './peopleSchema';

/**
 * The people and teams of the local edition, kept in the browser's saved settings (and so in data/teams.json).
 * They exist to assign work and to invite to stand-ups: nobody signs in and no email is sent.
 */

export interface PeopleData { directory: Record<string, Person>; teams: Team[] }
export type Outcome = { ok: true } | { ok: false; error: string };

const CHANGED = 'lira-people-changed';
const ok: Outcome = { ok: true };
const fail = (error: string): Outcome => ({ ok: false, error });

function readJson(key: string): unknown {
  try { return JSON.parse(appStorage.get(key) ?? 'null'); } catch { return null; }
}

/** Saved and checked; false when the browser refuses (full or blocked), and then nothing has changed. */
function writeJson(key: string, value: unknown): boolean {
  try { appStorage.set(key, JSON.stringify(value)); return true; } catch { return false; }
}

export function loadPeople(): PeopleData {
  return { directory: parseDirectory(readJson(DIRECTORY_KEY)), teams: parseTeams(readJson(TEAMS_KEY)) };
}

/** The storage keys of every list of people or teams that belongs to a space, project or sprint. */
export function scopeKeys(prefix: string): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(prefix)) keys.push(k);
    }
  } catch { /* storage unavailable: there are no lists to clean */ }
  return keys;
}

/** Takes `id` out of every list under `prefix` that holds it. */
function dropFromScopes(prefix: string, id: string): boolean {
  return scopeKeys(prefix).every(k => {
    const list = parseIdList(readJson(k));
    return !list.includes(id) || writeJson(k, list.filter(x => x !== id));
  });
}

function commit(changes: [string, unknown][]): Outcome {
  if (!changes.every(([k, v]) => writeJson(k, v))) return fail('Could not save. The browser storage is full or blocked.');
  window.dispatchEvent(new Event(CHANGED));
  return ok;
}

/** Subscribes to every change made here or in another tab; returns the way to stop. */
export function onPeopleChanged(listener: () => void): () => void {
  window.addEventListener(CHANGED, listener);
  window.addEventListener('storage', listener);
  return () => { window.removeEventListener(CHANGED, listener); window.removeEventListener('storage', listener); };
}

/** A person's key comes from their name once, when they are added, and never changes: a rename must not break the lists that hold the key. */
export function personKeyFor(name: string, taken: ReadonlySet<string>): string {
  const slug = name.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'person';
  let key = slug;
  for (let n = 2; taken.has(key); n++) key = `${slug}-${n}`;
  return key;
}

function checkPerson(name: string, email: string): { error: string } | { name: string; email: string } {
  const n = checkName(name);
  if (!n.success) return { error: `Name: ${n.error.issues[0]?.message}` };
  const e = checkEmail(email);
  if (!e.success) return { error: `Email: ${e.error.issues[0]?.message}` };
  if (e.data === '') return { error: 'Email: Enter a valid email address' };
  return { name: n.data, email: e.data };
}

export function addPerson(name: string, email: string): Outcome {
  const checked = checkPerson(name, email);
  if ('error' in checked) return fail(checked.error);
  const { directory } = loadPeople();
  const key = personKeyFor(checked.name, new Set(Object.keys(directory)));
  return commit([[DIRECTORY_KEY, { ...directory, [key]: { key, ...checked } }]]);
}

export function updatePerson(key: string, name: string, email: string): Outcome {
  const checked = checkPerson(name, email);
  if ('error' in checked) return fail(checked.error);
  const { directory } = loadPeople();
  if (!directory[key]) return fail('That person no longer exists.');
  return commit([[DIRECTORY_KEY, { ...directory, [key]: { key, ...checked } }]]);
}

/** Removing someone also takes them out of every team and every space, project and sprint list, so no list points at nobody. */
export function removePerson(key: string): Outcome {
  const { directory, teams } = loadPeople();
  if (!directory[key]) return ok;
  const rest = Object.fromEntries(Object.entries(directory).filter(([k]) => k !== key));
  const cleaned = dropFromScopes(SCOPE_PEOPLE_PREFIX, key);
  const result = commit([[DIRECTORY_KEY, rest], [TEAMS_KEY, teams.map(t => ({ ...t, memberKeys: t.memberKeys.filter(k => k !== key) }))]]);
  return cleaned ? result : fail('Could not save. The browser storage is full or blocked.');
}

export function createTeam(name: string): Outcome {
  const n = checkName(name);
  if (!n.success) return fail(`Name: ${n.error.issues[0]?.message}`);
  const { teams } = loadPeople();
  if (teams.length >= MAX_TEAMS) return fail(`Keep to ${MAX_TEAMS} teams or fewer.`);
  return commit([[TEAMS_KEY, [...teams, { id: uuid(), name: n.data, memberKeys: [] }]]]);
}

function changeTeam(id: string, change: (t: Team, directory: Record<string, Person>) => Team): Outcome {
  const { directory, teams } = loadPeople();
  if (!teams.some(t => t.id === id)) return fail('That team no longer exists.');
  return commit([[TEAMS_KEY, teams.map(t => (t.id === id ? change(t, directory) : t))]]);
}

export function renameTeam(id: string, name: string): Outcome {
  const n = checkName(name);
  if (!n.success) return fail(`Name: ${n.error.issues[0]?.message}`);
  return changeTeam(id, t => ({ ...t, name: n.data }));
}

/** Only people who are in the directory can be members, so a stale tick cannot put a stranger in a team. */
export function setTeamMembers(id: string, memberKeys: string[]): Outcome {
  return changeTeam(id, (t, directory) => ({ ...t, memberKeys: [...new Set(memberKeys)].filter(k => directory[k]) }));
}

export function removeTeam(id: string): Outcome {
  const { teams } = loadPeople();
  if (!teams.some(t => t.id === id)) return ok;
  const cleaned = dropFromScopes(SCOPE_TEAMS_PREFIX, id);
  const result = commit([[TEAMS_KEY, teams.filter(t => t.id !== id)]]);
  return cleaned ? result : fail('Could not save. The browser storage is full or blocked.');
}

export const teamCountOf = (teams: readonly Team[], key: string): number => teams.filter(t => t.memberKeys.includes(key)).length;

export interface ScopePeople { people: Person[]; teams: Team[]; assignable: Person[] }

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

/** Who is linked to a space or project (`space:6`, `project:<id>`), and everyone who can be assigned there: the linked people and the members of the linked teams. Ids that no longer exist are left out. */
export function peopleOfScope(owner: string): ScopePeople {
  const { directory, teams } = loadPeople();
  const people = parseIdList(readJson(SCOPE_PEOPLE_PREFIX + owner)).flatMap(k => directory[k] ?? []);
  const teamIds = new Set(parseIdList(readJson(SCOPE_TEAMS_PREFIX + owner)));
  const linked = teams.filter(t => teamIds.has(t.id));
  const members = linked.flatMap(t => t.memberKeys.flatMap(k => directory[k] ?? []));
  const everyone = new Map([...people, ...members].map(p => [p.key, p]));
  return { people: people.sort(byName), teams: linked.sort(byName), assignable: [...everyone.values()].sort(byName) };
}

/** Adds or takes out one id of a scope's list; asking for what is already so changes nothing. */
function setLink(prefix: string, owner: string, id: string, on: boolean): Outcome {
  if (!IdListSchema.safeParse([owner]).success) return fail('That space or project cannot be used here.');
  const storeKey = prefix + owner;
  const list = parseIdList(readJson(storeKey));
  if (list.includes(id) === on) return ok;
  return commit([[storeKey, on ? [...list, id] : list.filter(x => x !== id)]]);
}

export function linkPerson(owner: string, personKey: string): Outcome {
  return loadPeople().directory[personKey] ? setLink(SCOPE_PEOPLE_PREFIX, owner, personKey, true) : fail('That person no longer exists.');
}

export const unlinkPerson = (owner: string, personKey: string): Outcome => setLink(SCOPE_PEOPLE_PREFIX, owner, personKey, false);

export function linkTeam(owner: string, teamId: string): Outcome {
  return loadPeople().teams.some(t => t.id === teamId) ? setLink(SCOPE_TEAMS_PREFIX, owner, teamId, true) : fail('That team no longer exists.');
}

export const unlinkTeam = (owner: string, teamId: string): Outcome => setLink(SCOPE_TEAMS_PREFIX, owner, teamId, false);
