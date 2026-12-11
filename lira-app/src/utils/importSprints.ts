import { z } from 'zod';

/** The browser keys the app keeps sprints in (`sprintUtils`); the hosted edition shares them with the organisation through `kvMirror`. */
export const SPRINT_KEYS = ['lira_sprint_meta', 'lira_planned_sprints', 'lira_deleted_sprints', 'lira_sprint_defs'] as const;
type SprintKey = (typeof SPRINT_KEYS)[number];

const MONTH = /^\d{4}-\d{2}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const META_KEY = /^(all|\d+):(\d{4}-\d{2}(-\d{2})?)$/;
const goal = z.record(z.string(), z.unknown());
const def = z.object({ start: z.string().regex(DAY), end: z.string().regex(DAY), kind: z.enum(['weekly', 'biweekly', 'days']), name: z.string().max(200).optional() });

export interface ImportSprints { meta: Record<string, Record<string, unknown>>; planned: string[]; deleted: string[]; defs: Record<string, unknown> }

/** The local edition's file keeps a value as JSON, or as the text the browser held when it was not JSON. */
const stored = (v: unknown): unknown => {
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v) as unknown; } catch { return null; }
};
const months = (v: unknown): string[] => (Array.isArray(v) ? v.filter((m): m is string => typeof m === 'string' && MONTH.test(m)) : []);
/** Only the entries that pass the check are kept; one bad entry does not cost the rest. */
const entriesOf = <T,>(v: unknown, keyOk: RegExp, check: z.ZodType<T>): Record<string, T> => {
  const value = stored(v);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).flatMap(([k, x]) => { const r = check.safeParse(x); return keyOk.test(k) && r.success ? [[k, r.data]] : []; }));
};

/** The sprints in a local edition's `sprints.json` (its `entries`), checked: goals, planned and deleted months, and custom sprints. */
export function readSprints(entries: Record<string, unknown>): ImportSprints {
  return {
    meta: entriesOf(entries.lira_sprint_meta, META_KEY, goal),
    planned: months(stored(entries.lira_planned_sprints)),
    deleted: months(stored(entries.lira_deleted_sprints)),
    defs: entriesOf(entries.lira_sprint_defs, DAY, def),
  };
}

export const countSprints = (s: ImportSprints): number => Object.keys(s.meta).length + s.planned.length + Object.keys(s.defs).length;

const parsed = (raw: string | null | undefined, fallback: unknown): unknown => { try { return raw ? JSON.parse(raw) as unknown : fallback; } catch { return fallback; } };
/** The organisation's own value, kept whole: only what is imported is checked and filtered. */
const record = (raw: string | null | undefined): Record<string, unknown> => { const v = parsed(raw, {}); return typeof v === 'object' && v !== null && !Array.isArray(v) ? { ...v } : {}; };

/** A goal names its space by number, so it follows the space to its new number; one for a space that was not imported is dropped. */
export function movedMeta(s: ImportSprints, spaceIds: Map<number, number>): [string, Record<string, unknown>][] {
  return Object.entries(s.meta).flatMap(([key, value]): [string, Record<string, unknown>][] => {
    const [scope, sprint] = key.split(/:(.*)/s);
    const id = scope === 'all' ? 'all' : spaceIds.get(Number(scope));
    if (id === undefined) return [];
    const ids = Array.isArray(value.spaceIds) ? value.spaceIds.flatMap(n => (typeof n === 'number' && spaceIds.has(n) ? [spaceIds.get(n)] : [])) : undefined;
    return [[`${id}:${sprint}`, ids ? { ...value, spaceIds: ids } : value]];
  });
}

/**
 * The organisation's sprint values with the imported ones added. What the organisation already has is kept as it is, so importing
 * the same file twice adds nothing. `added` counts the goals, planned months and custom sprints that were new.
 */
export function mergeSprints(current: Readonly<Record<string, string | null | undefined>>, s: ImportSprints, spaceIds: Map<number, number>): { values: Record<SprintKey, string>; added: number } {
  const metaNow = record(current.lira_sprint_meta); const defsNow = record(current.lira_sprint_defs);
  const plannedNow = months(parsed(current.lira_planned_sprints, []));
  let added = 0;
  for (const [key, value] of movedMeta(s, spaceIds)) if (!(key in metaNow)) { metaNow[key] = value; added += 1; }
  for (const [key, value] of Object.entries(s.defs)) if (!(key in defsNow)) { defsNow[key] = value; added += 1; }
  const planned = [...new Set([...plannedNow, ...s.planned])].sort();
  added += planned.length - plannedNow.length;
  const deleted = [...new Set([...months(parsed(current.lira_deleted_sprints, [])), ...s.deleted])].sort();
  return { values: { lira_sprint_meta: JSON.stringify(metaNow), lira_planned_sprints: JSON.stringify(planned), lira_deleted_sprints: JSON.stringify(deleted), lira_sprint_defs: JSON.stringify(defsNow) }, added };
}
