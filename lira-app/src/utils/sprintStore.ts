import type { Retro, SprintDef, SprintMeta } from '../types/sprint';
import {
  deleteHostedSprint, hostedDefs, hostedDeleted, hostedMeta, hostedPlanned, patchSprint, SPRINTS_EVENT, type SprintPatch,
} from '../services/hostedSprints';
import { appStorage } from './appStorage';
import { isHosted } from './edition';

/**
 * Where a sprint's details are kept. The local edition keeps four values in the browser (mirrored to files in data/); the hosted edition
 * keeps them as rows on the server (ADR-0015), read from a copy this module asks `hostedSprints` for. The same functions serve both.
 */
export { SPRINTS_EVENT };
export type { Retro, SprintMeta };

const CUSTOM_SPRINT_KEY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_KEY = /^\d{4}-\d{2}$/;
export const isCustomSprint = (key: string) => CUSTOM_SPRINT_KEY.test(key);

const DEFS_KEY = 'lira_sprint_defs';
const PLANNED_KEY = 'lira_planned_sprints';
const DELETED_KEY = 'lira_deleted_sprints';
const META_KEY = 'lira_sprint_meta';

const announce = () => { window.dispatchEvent(new Event(SPRINTS_EVENT)); };
function readJson<T>(key: string, fallback: T): T {
  try { return JSON.parse(appStorage.get(key) || JSON.stringify(fallback)) as T; } catch { return fallback; }
}
function writeJson(key: string, value: unknown) {
  try { appStorage.set(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}
const months = (value: unknown): string[] => (Array.isArray(value) ? value.filter((k): k is string => typeof k === 'string' && MONTH_KEY.test(k)) : []);

/** Custom sprints by their first day. */
export function getSprintDefs(): Record<string, SprintDef> {
  if (isHosted()) return hostedDefs();
  const parsed = readJson<unknown>(DEFS_KEY, {});
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const out: Record<string, SprintDef> = {};
  for (const [k, v] of Object.entries(parsed as Record<string, SprintDef>)) {
    if (isCustomSprint(k) && v && CUSTOM_SPRINT_KEY.test(v.end)) out[k] = v;
  }
  return out;
}

/** Sprints the user created ahead of time (months that may not have tickets yet). */
export const getPlannedSprints = (): string[] => (isHosted() ? hostedPlanned() : months(readJson<unknown>(PLANNED_KEY, [])));

/** Sprints the user deleted. Months are listed contiguously, so a deleted month in the middle must be remembered to stay hidden. */
export const getDeletedSprints = (): string[] => (isHosted() ? hostedDeleted() : months(readJson<unknown>(DELETED_KEY, [])));

const setDeleted = (list: string[]) => { writeJson(DELETED_KEY, Array.from(new Set(list)).sort()); };
const readMeta = (): Record<string, SprintMeta> => readJson<Record<string, SprintMeta>>(META_KEY, {});

export function getSprintMeta(spaceId: number | 'all', key: string): SprintMeta {
  return isHosted() ? hostedMeta(spaceId, key) : readMeta()[`${spaceId}:${key}`] || {};
}

/** The server decides who may set what and stamps the close time itself, so the browser's `completedAt` is not sent. */
function hostedPatch(patch: SprintMeta): SprintPatch {
  const out: SprintPatch = {};
  if ('goal' in patch) out.goal = patch.goal ?? null;
  if ('capacity' in patch) out.capacity = patch.capacity ?? null;
  if ('retro' in patch) out.retro = patch.retro ?? null;
  if ('spaceIds' in patch) out.spaceIds = patch.spaceIds ?? null;
  return out;
}

export function setSprintMeta(spaceId: number | 'all', key: string, patch: SprintMeta) {
  if (isHosted()) {
    const body = hostedPatch(patch);
    if (Object.keys(body).length) void patchSprint(spaceId, key, body);
    return;
  }
  const store = readMeta();
  store[`${spaceId}:${key}`] = { ...store[`${spaceId}:${key}`], ...patch };
  writeJson(META_KEY, store);
}

/** A sprint made ahead of time. Making it again brings a deleted one back. */
export function savePlannedSprint(key: string) {
  if (isHosted()) { void patchSprint('all', key, { planned: true }); return; }
  writeJson(PLANNED_KEY, Array.from(new Set([...getPlannedSprints(), key])).sort());
  setDeleted(getDeletedSprints().filter(k => k !== key));
  announce();
}

export function saveCustomSprint(def: SprintDef) {
  if (isHosted()) { void patchSprint('all', def.start, { def: { end: def.end, kind: def.kind, name: def.name ?? null } }); return; }
  writeJson(DEFS_KEY, { ...getSprintDefs(), [def.start]: def });
  setDeleted(getDeletedSprints().filter(k => k !== def.start));
  announce();
}

/** Removes a sprint's goal, closed state, plan and definition, and hides the month. Resolves false when the server refused (hosted edition). */
export async function removeSprint(key: string): Promise<boolean> {
  if (isHosted()) return deleteHostedSprint(key);
  setDeleted([...getDeletedSprints(), key]);
  if (isCustomSprint(key)) {
    const defs = getSprintDefs();
    delete defs[key];
    writeJson(DEFS_KEY, defs);
  }
  writeJson(PLANNED_KEY, getPlannedSprints().filter(k => k !== key));
  const meta = readMeta();
  for (const k of Object.keys(meta)) if (k.endsWith(`:${key}`)) delete meta[k];
  writeJson(META_KEY, meta);
  announce();
  return true;
}
