/**
 * Disk persistence helpers used by the Vite dev-server plugin (vite.config.ts).
 * Kept free of Vite imports so they can be unit-tested.
 *
 * Files written (all under <repo>/data):
 *   projects.json, sprints.json, teams.json, standups.json, board-config.json, dashboards.json, settings.json
 *   roadmaps/index.json + roadmaps/<id>.json   <- one file per roadmap
 *   private/secrets.json   <- git-ignored (API keys)
 */
import fs from 'node:fs/promises'
import path from 'node:path'

const STORE_FILES = ['projects', 'roadmaps', 'sprints', 'teams', 'standups', 'board-config', 'dashboards', 'mindmaps', 'storyboxes', 'settings', 'secrets'] as const
type StoreFile = (typeof STORE_FILES)[number]
type StoreEntries = Record<string, unknown>

export const isStoreFile = (name: string): name is StoreFile => (STORE_FILES as readonly string[]).includes(name)

export const storePath = (dataDir: string, name: StoreFile) =>
  name === 'secrets' ? path.join(dataDir, 'private', 'secrets.json') : path.join(dataDir, `${name}.json`)

/** Recursively sorts object keys so the same data always serialises identically (stable git diffs). */
export function sortKeys<T>(value: T): T {
  if (Array.isArray(value)) return value.map(sortKeys) as unknown as T
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as object).sort().map(k => [k, sortKeys((value as Record<string, unknown>)[k])]),
    ) as T
  }
  return value
}

type JsonObject = Record<string, unknown>
const isObject = (v: unknown): v is JsonObject => !!v && typeof v === 'object' && !Array.isArray(v)

/** A space as stored on disk: only `id` and `key` are relied on, everything else is passed through untouched. */
export interface SpaceRecord extends JsonObject { id: number; key: string; name?: string }
/** A ticket as stored on disk: only `spaceId` is relied on here. */
export interface IssueRecord extends JsonObject { spaceId?: number }
/** What the dev server hands to the app: all spaces and all tickets. */
export interface WorkspaceData extends JsonObject { spaces: SpaceRecord[]; issues: IssueRecord[]; exists?: boolean }

/** The JSON object in a file, or undefined when the file is missing, unreadable or not an object. */
async function readJson(file: string): Promise<JsonObject | undefined> {
  try {
    const parsed: unknown = JSON.parse(await fs.readFile(file, 'utf-8'))
    return isObject(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

/** True when something exists at the path. */
const exists = (file: string) => fs.access(file).then(() => true, () => false)

let queue: Promise<unknown> = Promise.resolve()

/** Runs one store operation at a time, so a read never sees a file that a save has half written. */
export function exclusive<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job)
  queue = run.catch(() => undefined)
  return run
}

import { safeSpaceKey, hasPrototypePollution } from './guard.ts'

const safeId = (id: unknown) => String(id).replace(/[^a-zA-Z0-9_-]/g, '_')
const roadmapsDir = (dataDir: string) => path.join(dataDir, 'roadmaps')

/** Roadmaps live in data/roadmaps/<id>.json (one file each) with an index; the old single data/roadmaps.json is still read. */
async function readRoadmaps(dataDir: string): Promise<unknown[] | undefined> {
  const dir = roadmapsDir(dataDir)
  const index = await readJson(path.join(dir, 'index.json'))
  if (index && Array.isArray(index.roadmaps)) {
    const out: unknown[] = []
    const seen = new Set<string>()
    const add = async (file: string) => {
      if (seen.has(file)) return
      seen.add(file)
      const parsed = await readJson(path.join(dir, file))
      if (parsed?.roadmap) out.push(parsed.roadmap)
    }
    for (const r of index.roadmaps as { file?: string }[]) if (r && typeof r.file === 'string') await add(path.basename(r.file))
    try {
      for (const f of await fs.readdir(dir)) if (f.endsWith('.json') && f !== 'index.json') await add(f) // files added by hand
    } catch { /* folder vanished */ }
    return out
  }
  const legacy = await readJson(path.join(dataDir, 'roadmaps.json'))
  const legacyEntries = legacy?.entries
  if (isObject(legacyEntries) && Array.isArray(legacyEntries.lira_roadmaps)) return legacyEntries.lira_roadmaps
  return undefined
}

type RoadmapRecord = { id?: unknown; name?: unknown; items?: unknown[]; starred?: boolean; archived?: boolean }
type RoadmapIndexEntry = { id: string; name: string; file: string; items: number; starred?: boolean; archived?: boolean }

/** The line in the index for one roadmap. */
const indexEntry = (rm: RoadmapRecord, file: string): RoadmapIndexEntry => ({ id: String(rm.id), name: String(rm.name ?? ''), file, items: Array.isArray(rm.items) ? rm.items.length : 0, ...(rm.starred ? { starred: true } : {}), ...(rm.archived ? { archived: true } : {}) })

/** Deletes the files of roadmaps that were removed. Returns true when any file was deleted. */
async function removeStaleRoadmapFiles(dir: string, keep: Set<string>): Promise<boolean> {
  let removed = false
  try {
    for (const f of await fs.readdir(dir)) {
      if (f.endsWith('.json') && !keep.has(f)) { await fs.unlink(path.join(dir, f)); removed = true }
    }
  } catch { /* nothing to clean */ }
  return removed
}

/** Writes one JSON file per roadmap plus an index. Only changed files are touched; removed roadmaps lose their file. */
async function writeRoadmaps(dataDir: string, entries: Record<string, unknown>, now = new Date()): Promise<boolean> {
  if (!Array.isArray(entries.lira_roadmaps)) return false // nothing to say about roadmaps: never delete files because a key is absent
  const list = entries.lira_roadmaps as RoadmapRecord[]
  const dir = roadmapsDir(dataDir)
  let changed = false
  const keep = new Set<string>(['index.json'])
  const ts = now.toISOString()
  const index: RoadmapIndexEntry[] = []
  for (const rm of list) {
    if (!rm || rm.id === undefined) continue
    const file = `${safeId(rm.id)}.json`
    keep.add(file)
    index.push(indexEntry(rm, file))
    if (await writeJsonIfChanged(path.join(dir, file), { version: 1, updatedAt: ts, roadmap: rm }, ['updatedAt'])) changed = true
  }
  if (await writeJsonIfChanged(path.join(dir, 'index.json'), { version: 1, updatedAt: ts, roadmaps: index }, ['updatedAt'])) changed = true
  if (await removeStaleRoadmapFiles(dir, keep)) changed = true
  const legacy = path.join(dataDir, 'roadmaps.json')
  if (await exists(legacy)) { await fs.unlink(legacy); changed = true } // migrated into the folder
  return changed
}

/** Reads every store file. Missing or corrupt files are skipped. */
export const readStore = (dataDir: string) => exclusive(() => readStoreNow(dataDir))

async function readStoreNow(dataDir: string): Promise<Record<string, StoreEntries>> {
  const out: Record<string, StoreEntries> = {}
  for (const name of STORE_FILES) {
    if (name === 'roadmaps') {
      const list = await readRoadmaps(dataDir)
      if (list) out.roadmaps = { lira_roadmaps: list }
      continue
    }
    const parsed = await readJson(storePath(dataDir, name))
    if (parsed && isObject(parsed.entries)) out[name] = parsed.entries
  }
  return out
}

/**
 * Writes the given store files. A file is only touched when its entries actually changed,
 * and `updatedAt` only moves when they do. Returns the names that were written.
 */
export const writeStore = (dataDir: string, files: Record<string, StoreEntries>, now = new Date()) => exclusive(() => writeStoreNow(dataDir, files, now))

/** Writes one store file when its entries changed. Returns true when it was written. */
async function writeStoreFile(dataDir: string, name: StoreFile, entries: StoreEntries, now: Date): Promise<boolean> {
  const file = storePath(dataDir, name)
  const sorted = sortKeys(entries)
  const existing = await readJson(file)
  if (existing && JSON.stringify(existing.entries) === JSON.stringify(sorted)) return false
  await fs.mkdir(path.dirname(file), { recursive: true })
  const payload = { version: 1, updatedAt: now.toISOString(), entries: sorted }
  await fs.writeFile(file, `${JSON.stringify(payload, null, 2)}
`, 'utf-8')
  return true
}

async function writeStoreNow(dataDir: string, files: Record<string, StoreEntries>, now: Date): Promise<string[]> {
  const written: string[] = []
  if (hasPrototypePollution(files)) throw new Error('Refusing to save: reserved key in data')
  for (const [name, entries] of Object.entries(files)) {
    if (!isStoreFile(name) || !entries || typeof entries !== 'object') continue
    const changed = name === 'roadmaps' ? await writeRoadmaps(dataDir, entries, now) : await writeStoreFile(dataDir, name, entries, now)
    if (changed) written.push(name)
  }
  return written
}

/**
 * Writes `payload` as JSON unless the file already holds identical content,
 * ignoring the timestamp fields in `tsKeys` (so a save with no real change leaves git clean).
 */
export async function writeJsonIfChanged(file: string, payload: Record<string, unknown>, tsKeys: string[] = []): Promise<boolean> {
  const strip = (o: Record<string, unknown>) => {
    const c = { ...o }
    tsKeys.forEach(k => { delete c[k]; })
    return JSON.stringify(c)
  }
  const existing = await readJson(file)
  if (existing && typeof existing === 'object' && strip(existing) === strip(payload)) return false
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, JSON.stringify(payload, null, 2), 'utf-8')
  return true
}

/** Splits tickets by space. Tickets whose space is gone are returned as orphans so nothing is lost. */
function groupBySpace(spaces: SpaceRecord[], issues: IssueRecord[]) {
  const bySpace = new Map<number, IssueRecord[]>(spaces.map(s => [s.id, []]))
  const orphans: IssueRecord[] = []
  for (const issue of issues) {
    const list = issue.spaceId === undefined ? undefined : bySpace.get(issue.spaceId)
    if (list) list.push(issue)
    else orphans.push(issue)
  }
  return { bySpace, orphans }
}

/**
 * Tickets and spaces: data/spaces.json (manifest), data/spaces/<KEY>.json (one file per space) and the
 * consolidated data/lira-workspace.json. Every write goes through writeJsonIfChanged, so a save only
 * touches the files whose content really changed.
 */
/** Where one workspace keeps its files. */
interface StorePaths { dataDir: string; spacesDir: string; spacesManifestFile: string; legacyDataFile: string }

const storePaths = (dataDir: string): StorePaths => ({
  dataDir,
  spacesDir: path.resolve(dataDir, 'spaces'),
  spacesManifestFile: path.resolve(dataDir, 'spaces.json'),
  legacyDataFile: path.resolve(dataDir, 'lira-workspace.json'),
})

async function ensureDirs({ spacesDir }: StorePaths) {
  await fs.mkdir(spacesDir, { recursive: true }) // also creates the data folder above it
}

/** The tickets in one file. A file holds either a bare list or { issues: [...] }. */
async function readIssueFile(file: string, errorLabel: string): Promise<IssueRecord[]> {
  try {
    const parsed: unknown = JSON.parse(await fs.readFile(file, 'utf-8'))
    if (Array.isArray(parsed)) return parsed as IssueRecord[]
    return isObject(parsed) && Array.isArray(parsed.issues) ? (parsed.issues as IssueRecord[]) : []
  } catch (err) {
    console.error(errorLabel, err)
    return []
  }
}

/** The primary layout: the manifest plus one file per space (and the orphans file). */
async function loadFromSpaceFiles({ spacesDir, spacesManifestFile }: StorePaths): Promise<WorkspaceData | undefined> {
  if (!(await exists(spacesManifestFile)) || !(await exists(spacesDir))) return undefined
  try {
    const manifest = JSON.parse(await fs.readFile(spacesManifestFile, 'utf-8')) as JsonObject
    const spaces = (Array.isArray(manifest.spaces) ? manifest.spaces : []) as SpaceRecord[]
    const issues: IssueRecord[] = []
    for (const space of spaces) {
      const spaceFile = path.resolve(spacesDir, `${safeSpaceKey(space.key, space.id)}.json`)
      if (await exists(spaceFile)) issues.push(...await readIssueFile(spaceFile, `[LocalFileDB] Error reading space file ${spaceFile}:`))
    }
    const orphanFile = path.resolve(spacesDir, '_orphans.json')
    if (await exists(orphanFile)) issues.push(...await readIssueFile(orphanFile, '[LocalFileDB] Error reading orphan issues file:'))
    return {
      version: '2.0.0',
      savedAt: typeof manifest.savedAt === 'string' ? manifest.savedAt : new Date().toISOString(),
      filePath: 'data/spaces/*.json',
      spaces,
      issues,
    }
  } catch (err) {
    console.warn('[LocalFileDB] Error loading space files, checking legacy file:', err)
    return undefined
  }
}

/** The old single file. It is read once and migrated into the per-space layout. */
async function loadFromLegacyFile(p: StorePaths): Promise<WorkspaceData | undefined> {
  const { legacyDataFile } = p
  if (!(await exists(legacyDataFile))) return undefined
  try {
    const parsed = JSON.parse(await fs.readFile(legacyDataFile, 'utf-8')) as WorkspaceData
    if (Array.isArray(parsed.spaces) && parsed.spaces.length > 0) await saveAllDataToDisk(p, parsed.spaces, parsed.issues || [])
    return parsed
  } catch (err) {
    console.error('[LocalFileDB] Error reading legacy data file:', err)
    return undefined
  }
}

async function loadAllDataFromDisk(p: StorePaths): Promise<WorkspaceData> {
  await ensureDirs(p)
  return (await loadFromSpaceFiles(p)) ?? (await loadFromLegacyFile(p)) ?? { exists: false, spaces: [], issues: [] }
}

/** Writes one file per space and returns the manifest entries. `activeFiles` collects the file names that must stay. */
async function writeSpaceFiles({ spacesDir }: StorePaths, spaces: SpaceRecord[], bySpace: Map<number, IssueRecord[]>, nowIso: string, activeFiles: Set<string>) {
  const entries: (SpaceRecord & { issueCount: number; file: string })[] = []
  for (const space of spaces) {
    const fileName = `${safeSpaceKey(space.key, space.id)}.json`
    activeFiles.add(fileName)
    const spaceIssues = bySpace.get(space.id) || []
    await writeJsonIfChanged(path.resolve(spacesDir, fileName), {
      version: '2.0.0',
      spaceId: space.id,
      spaceKey: space.key,
      spaceName: space.name,
      updatedAt: nowIso,
      issueCount: spaceIssues.length,
      space,
      issues: spaceIssues,
    }, ['updatedAt'])
    entries.push({ ...space, issueCount: spaceIssues.length, file: `spaces/${fileName}` })
  }
  return entries
}

/** Deletes the files of spaces that no longer exist. */
async function removeStaleSpaceFiles({ spacesDir }: StorePaths, activeFiles: Set<string>) {
  try {
    for (const file of await fs.readdir(spacesDir)) {
      if (file.endsWith('.json') && !activeFiles.has(file)) await fs.unlink(path.resolve(spacesDir, file))
    }
  } catch (err) {
    console.warn('[LocalFileDB] Stale file cleanup warning:', err)
  }
}

async function saveAllDataToDisk(p: StorePaths, spaces: SpaceRecord[], issues: IssueRecord[]) {
  const { spacesDir, spacesManifestFile, legacyDataFile } = p
  await ensureDirs(p)
  const nowIso = new Date().toISOString()
  const { bySpace, orphans } = groupBySpace(spaces, issues)
  const activeFiles = new Set<string>()

  const manifestSpaces = await writeSpaceFiles(p, spaces, bySpace, nowIso, activeFiles)

  if (orphans.length > 0) {
    activeFiles.add('_orphans.json')
    await writeJsonIfChanged(path.resolve(spacesDir, '_orphans.json'), {
      version: '2.0.0',
      updatedAt: nowIso,
      count: orphans.length,
      issues: orphans,
    }, ['updatedAt'])
  }

  await writeJsonIfChanged(spacesManifestFile, {
    version: '2.0.0',
    savedAt: nowIso,
    spaceCount: spaces.length,
    totalIssueCount: issues.length,
    spaces: manifestSpaces,
  }, ['savedAt'])

  await removeStaleSpaceFiles(p, activeFiles)

  // keep the master consolidated lira-workspace.json in step
  try {
    await writeJsonIfChanged(legacyDataFile, { version: '2.0.0', savedAt: nowIso, filePath: legacyDataFile, spaces, issues }, ['savedAt'])
  } catch (err) {
    console.warn('[LocalFileDB] Error updating master lira-workspace.json:', err)
  }

  return {
    success: true,
    savedAt: nowIso,
    filePath: 'data/spaces/*.json',
    counts: { spaces: spaces.length, issues: issues.length, spaceFiles: manifestSpaces.length },
  }
}

export function createSpaceStore(dataDir: string) {
  const p = storePaths(dataDir)
  return {
    ensureDirs: () => exclusive(() => ensureDirs(p)),
    loadAllDataFromDisk: () => exclusive(() => loadAllDataFromDisk(p)),
    saveAllDataToDisk: (spaces: SpaceRecord[], issues: IssueRecord[]) => exclusive(() => saveAllDataToDisk(p, spaces, issues)),
  }
}
