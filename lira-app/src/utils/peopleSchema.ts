import { z } from 'zod';

/** What the local edition keeps about people and teams. The server (server/teamsFile.ts) and the browser (peopleStore.ts) both read it from here. */

export const MAX_TEAMS = 200;
const MAX_LIST = 1000;
const NO_CONTROL = /^[^\p{Cc}]*$/u;
const UNSAFE_KEYS = ['__proto__', 'constructor', 'prototype'];

const text = z.string().trim().max(80, 'Use 80 characters or fewer').regex(NO_CONTROL, 'Use plain text');
const label = text.min(1, 'Enter a name');
// An empty address is allowed: stand-ups keep people from tickets before anyone knows their email.
const email = z.string().trim().toLowerCase().max(254, 'Use 254 characters or fewer')
  .refine(v => v === '' || z.email().safeParse(v).success, 'Enter a valid email address');
const key = z.string().min(1).max(254).regex(NO_CONTROL).refine(k => !UNSAFE_KEYS.includes(k), 'Not allowed');
const idList = z.array(key).max(MAX_LIST);

// A person from a ticket may have no name yet (stand-ups then show the email), so the directory allows an empty one; the forms do not.
export const PersonSchema = z.strictObject({ key, name: text, email });
export const TeamSchema = z.strictObject({ id: z.string().min(1).max(64).regex(NO_CONTROL), name: label, memberKeys: idList });
export const TeamsSchema = z.array(TeamSchema).max(MAX_TEAMS, `Keep to ${MAX_TEAMS} teams or fewer`);
export const DirectorySchema = z.record(z.string(), PersonSchema)
  .refine(d => Object.entries(d).every(([k, p]) => k === p.key), 'A person is stored under their own key');
export const IdListSchema = idList;

export type Person = z.infer<typeof PersonSchema>;
export type Team = z.infer<typeof TeamSchema>;

export const DIRECTORY_KEY = 'lira_team_directory';
export const TEAMS_KEY = 'lira_teams';
export const SCOPE_PEOPLE_PREFIX = 'lira_scope_team:';
export const SCOPE_TEAMS_PREFIX = 'lira_scope_teams:';

/** The schema a key of the teams file must satisfy, or undefined for a key that does not belong there. */
export function schemaForTeamsKey(k: string): z.ZodType | undefined {
  if (k === DIRECTORY_KEY) return DirectorySchema;
  if (k === TEAMS_KEY) return TeamsSchema;
  if (k.startsWith(SCOPE_PEOPLE_PREFIX) || k.startsWith(SCOPE_TEAMS_PREFIX)) return IdListSchema;
  return undefined;
}

/** What the person typed into the form for a name or an email, or the first thing wrong with it. */
export const checkName = (v: string) => label.safeParse(v);
export const checkEmail = (v: string) => email.safeParse(v);

/** Stored data is read leniently: whatever does not fit is left out, so damaged storage never stops a page. */
export function parseDirectory(value: unknown): Record<string, Person> {
  const out: Record<string, Person> = {};
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return out;
  for (const [k, v] of Object.entries(value)) {
    const p = PersonSchema.safeParse(v);
    if (p.success && p.data.key === k) out[k] = p.data;
  }
  return out;
}

export function parseTeams(value: unknown): Team[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: Team[] = [];
  for (const v of value) {
    const t = TeamSchema.safeParse(v);
    if (!t.success || seen.has(t.data.id) || out.length >= MAX_TEAMS) continue;
    seen.add(t.data.id);
    out.push(t.data);
  }
  return out;
}

export function parseIdList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => key.safeParse(v).success).slice(0, MAX_LIST);
}
