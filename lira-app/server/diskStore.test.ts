// @vitest-environment node
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSpaceStore, exclusive, isStoreFile, readStore, sortKeys, writeJsonIfChanged, writeStore } from './diskStore.ts'

const exists = (file: string) => fs.access(file).then(() => true, () => false)

let dir: string
beforeEach(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lira-store-')) })
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }) })

describe('sortKeys', () => {
  it('sorts nested object keys but keeps array order', () => {
    expect(JSON.stringify(sortKeys({ b: 1, a: { d: 1, c: [3, 1, 2] } }))).toBe('{"a":{"c":[3,1,2],"d":1},"b":1}')
  })
})

describe('writeStore / readStore', () => {
  it('writes each file under data/ and reads it back', async () => {
    await writeStore(dir, {
      projects: { lira_projects: [{ id: 'p1' }] },
      sprints: { lira_sprint_meta: { '1:2026-11': { goal: 'Ship' } } },
      secrets: { lira_gemini_api_key: 'k' },
    })
    expect(await exists(path.join(dir, 'projects.json'))).toBe(true)
    expect(await exists(path.join(dir, 'sprints.json'))).toBe(true)
    expect(await exists(path.join(dir, 'private', 'secrets.json'))).toBe(true)
    expect(await readStore(dir)).toEqual({
      projects: { lira_projects: [{ id: 'p1' }] },
      sprints: { lira_sprint_meta: { '1:2026-11': { goal: 'Ship' } } },
      secrets: { lira_gemini_api_key: 'k' },
    })
  })

  it('does not rewrite a file whose content has not changed (git stays clean)', async () => {
    await writeStore(dir, { teams: { b: 1, a: 2 } }, new Date('2026-01-01T00:00:00Z'))
    const file = path.join(dir, 'teams.json')
    const before = await fs.readFile(file, 'utf-8')
    const written = await writeStore(dir, { teams: { a: 2, b: 1 } }, new Date('2027-01-01T00:00:00Z'))
    expect(written).toEqual([])
    expect(await fs.readFile(file, 'utf-8')).toBe(before)
  })

  it('rewrites and bumps updatedAt when content changes, with stable key order', async () => {
    await writeStore(dir, { teams: { b: 1, a: 2 } }, new Date('2026-01-01T00:00:00Z'))
    const written = await writeStore(dir, { teams: { b: 1, a: 3 } }, new Date('2027-01-01T00:00:00Z'))
    expect(written).toEqual(['teams'])
    const parsed = JSON.parse(await fs.readFile(path.join(dir, 'teams.json'), 'utf-8'))
    expect(parsed.updatedAt).toBe('2027-01-01T00:00:00.000Z')
    expect(Object.keys(parsed.entries)).toEqual(['a', 'b'])
  })

  it('ignores unknown file names (no path traversal)', async () => {
    await writeStore(dir, { '../evil': { x: 1 }, nonsense: { x: 1 } })
    expect(await fs.readdir(dir)).toEqual([])
  })

  it('skips corrupt files when reading', async () => {
    await fs.writeFile(path.join(dir, 'projects.json'), '{broken')
    expect(await readStore(dir)).toEqual({})
  })
})

describe('exclusive', () => {
  it('runs jobs one after another, in the order they were asked for', async () => {
    const log: string[] = []
    const job = (name: string, ms: number) => exclusive(async () => { log.push(`${name} start`); await new Promise(r => setTimeout(r, ms)); log.push(`${name} end`) })
    await Promise.all([job('a', 20), job('b', 1)])
    expect(log).toEqual(['a start', 'a end', 'b start', 'b end'])
  })

  it('a job that fails does not block the next one', async () => {
    await expect(exclusive(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom')
    expect(await exclusive(async () => 'next')).toBe('next')
  })

  it('a read started during a save waits and sees the whole file', async () => {
    const entries = { lira_projects: Array.from({ length: 2000 }, (_, i) => ({ id: `p${i}`, name: 'x'.repeat(50) })) }
    const saving = writeStore(dir, { projects: entries })
    const reading = readStore(dir)
    await saving
    expect((await reading).projects).toEqual(entries)
  })
})

describe('writeJsonIfChanged', () => {
  it('ignores timestamp-only differences', async () => {
    const file = path.join(dir, 'space.json')
    expect(await writeJsonIfChanged(file, { updatedAt: 'a', issues: [1] }, ['updatedAt'])).toBe(true)
    expect(await writeJsonIfChanged(file, { updatedAt: 'b', issues: [1] }, ['updatedAt'])).toBe(false)
    expect(JSON.parse(await fs.readFile(file, 'utf-8')).updatedAt).toBe('a')
    expect(await writeJsonIfChanged(file, { updatedAt: 'c', issues: [1, 2] }, ['updatedAt'])).toBe(true)
  })
})

describe('one JSON file per roadmap', () => {
  const rm = (id: string, name: string, items = 1) => ({ id, name, items: Array.from({ length: items }, (_, i) => ({ id: `i${i}` })), lanes: [] })
  const dirOf = () => path.join(dir, 'roadmaps')

  it('writes data/roadmaps/<id>.json for each roadmap plus an index', async () => {
    await writeStore(dir, { roadmaps: { lira_roadmaps: [rm('rm-a', 'Alpha', 2), rm('rm-b', 'Beta')] } })
    expect((await fs.readdir(dirOf())).sort()).toEqual(['index.json', 'rm-a.json', 'rm-b.json'])
    const index = JSON.parse(await fs.readFile(path.join(dirOf(), 'index.json'), 'utf-8'))
    expect(index.roadmaps).toEqual([
      { id: 'rm-a', name: 'Alpha', file: 'rm-a.json', items: 2 },
      { id: 'rm-b', name: 'Beta', file: 'rm-b.json', items: 1 },
    ])
    expect(JSON.parse(await fs.readFile(path.join(dirOf(), 'rm-a.json'), 'utf-8')).roadmap.name).toBe('Alpha')
    expect(await exists(path.join(dir, 'roadmaps.json'))).toBe(false)
  })

  it('reads them back in index order', async () => {
    await writeStore(dir, { roadmaps: { lira_roadmaps: [rm('rm-b', 'Beta'), rm('rm-a', 'Alpha')] } })
    const read = (await readStore(dir)).roadmaps.lira_roadmaps as { id: string }[]
    expect(read.map(r => r.id)).toEqual(['rm-b', 'rm-a'])
  })

  it('only rewrites the roadmap that changed', async () => {
    await writeStore(dir, { roadmaps: { lira_roadmaps: [rm('rm-a', 'Alpha'), rm('rm-b', 'Beta')] } })
    const m = async (f: string) => (await fs.stat(path.join(dirOf(), f))).mtimeMs
    const [a0, b0] = [await m('rm-a.json'), await m('rm-b.json')]
    await new Promise(r => setTimeout(r, 30))
    const written = await writeStore(dir, { roadmaps: { lira_roadmaps: [rm('rm-a', 'Alpha'), rm('rm-b', 'Beta renamed')] } })
    expect(written).toEqual(['roadmaps'])
    expect(await m('rm-a.json')).toBe(a0)
    expect(await m('rm-b.json')).toBeGreaterThan(b0)
    expect(await writeStore(dir, { roadmaps: { lira_roadmaps: [rm('rm-a', 'Alpha'), rm('rm-b', 'Beta renamed')] } })).toEqual([])
  })

  it('removes the file of a deleted roadmap', async () => {
    await writeStore(dir, { roadmaps: { lira_roadmaps: [rm('rm-a', 'Alpha'), rm('rm-b', 'Beta')] } })
    await writeStore(dir, { roadmaps: { lira_roadmaps: [rm('rm-a', 'Alpha')] } })
    expect((await fs.readdir(dirOf())).sort()).toEqual(['index.json', 'rm-a.json'])
  })

  it('never deletes anything when the browser sends no roadmap data', async () => {
    await writeStore(dir, { roadmaps: { lira_roadmaps: [rm('rm-a', 'Alpha')] } })
    await writeStore(dir, { roadmaps: {} })
    expect(await exists(path.join(dirOf(), 'rm-a.json'))).toBe(true)
  })

  it('migrates the old single data/roadmaps.json into the folder', async () => {
    await fs.writeFile(path.join(dir, 'roadmaps.json'), JSON.stringify({ version: 1, entries: { lira_roadmaps: [rm('old', 'Old one')] } }))
    expect(((await readStore(dir)).roadmaps.lira_roadmaps as { id: string }[])[0].id).toBe('old')
    await writeStore(dir, { roadmaps: { lira_roadmaps: [rm('old', 'Old one')] } })
    expect(await exists(path.join(dir, 'roadmaps.json'))).toBe(false)
    expect(await exists(path.join(dirOf(), 'old.json'))).toBe(true)
  })

  it('keeps roadmap ids safe as file names', async () => {
    await writeStore(dir, { roadmaps: { lira_roadmaps: [rm('../evil', 'x')] } })
    expect((await fs.readdir(dirOf())).sort()).toEqual(['___evil.json', 'index.json'])
    expect(await exists(path.join(dir, 'evil.json'))).toBe(false)
  })
})

describe('edge cases and errors: store files', () => {
  it('reading a data folder that does not exist gives an empty result', async () => {
    expect(await readStore(path.join(dir, 'missing'))).toEqual({})
  })

  it('an empty workspace folder reads as empty', async () => {
    expect(await readStore(dir)).toEqual({})
  })

  it('a file that is valid JSON but not an object is skipped', async () => {
    await fs.writeFile(path.join(dir, 'teams.json'), '"just a string"')
    await fs.writeFile(path.join(dir, 'sprints.json'), '[]')
    expect(await readStore(dir)).toEqual({})
  })

  it('one corrupt file does not lose the others', async () => {
    await writeStore(dir, { teams: { a: 1 }, standups: { s: 2 } })
    await fs.writeFile(path.join(dir, 'teams.json'), '{broken')
    expect(await readStore(dir)).toEqual({ standups: { s: 2 } })
  })

  it('saving over a corrupt file repairs it', async () => {
    await fs.writeFile(path.join(dir, 'teams.json'), '{broken')
    expect(await writeStore(dir, { teams: { a: 1 } })).toEqual(['teams'])
    expect((await readStore(dir)).teams).toEqual({ a: 1 })
  })

  it('refuses a reserved key (__proto__) anywhere in the data and writes nothing', async () => {
    const hostile = JSON.parse('{"a": {"__proto__": {"x": 1}}}')
    await expect(writeStore(dir, { teams: { ok: 1 }, standups: hostile })).rejects.toThrow(/reserved key/)
    expect(await fs.readdir(dir)).toEqual([])
  })

  it('skips an entry that is null or not an object', async () => {
    const written = await writeStore(dir, { teams: null as unknown as Record<string, unknown>, standups: 'x' as unknown as Record<string, unknown> })
    expect(written).toEqual([])
    expect(await fs.readdir(dir)).toEqual([])
  })

  it('isStoreFile refuses names that are not store files', () => {
    for (const name of ['', '../teams', 'teams.json', '__proto__', 'constructor']) expect(isStoreFile(name)).toBe(false)
  })

  it('an index that lists a roadmap file that is gone still returns the other roadmaps', async () => {
    const rm = (id: string) => ({ id, name: id, items: [] })
    await writeStore(dir, { roadmaps: { lira_roadmaps: [rm('a'), rm('b')] } })
    await fs.unlink(path.join(dir, 'roadmaps', 'a.json'))
    expect(((await readStore(dir)).roadmaps.lira_roadmaps as { id: string }[]).map(r => r.id)).toEqual(['b'])
  })

  it('a corrupt roadmap file is skipped without losing the others', async () => {
    const rm = (id: string) => ({ id, name: id, items: [] })
    await writeStore(dir, { roadmaps: { lira_roadmaps: [rm('a'), rm('b')] } })
    await fs.writeFile(path.join(dir, 'roadmaps', 'a.json'), 'nope')
    expect(((await readStore(dir)).roadmaps.lira_roadmaps as { id: string }[]).map(r => r.id)).toEqual(['b'])
  })

  it('a roadmap without an id is not written', async () => {
    await writeStore(dir, { roadmaps: { lira_roadmaps: [{ name: 'no id' }, null] } })
    const index = JSON.parse(await fs.readFile(path.join(dir, 'roadmaps', 'index.json'), 'utf-8'))
    expect(index.roadmaps).toEqual([])
  })

  it('a failed job in the queue does not stop a save queued behind it', async () => {
    const failing = exclusive(() => Promise.reject(new Error('boom')))
    const saving = writeStore(dir, { teams: { a: 1 } })
    await expect(failing).rejects.toThrow('boom')
    expect(await saving).toEqual(['teams'])
  })

  it('a save that starts while a read is running does not change what the read returns', async () => {
    await writeStore(dir, { teams: { v: 1 } })
    const reading = readStore(dir)
    const saving = writeStore(dir, { teams: { v: 2 } })
    expect((await reading).teams).toEqual({ v: 1 })
    await saving
    expect((await readStore(dir)).teams).toEqual({ v: 2 })
  })
})

describe('edge cases and errors: spaces and tickets', () => {
  const space = (id: number, key: string) => ({ id, key, name: `Space ${key}` })
  const ticket = (id: string, spaceId?: number) => ({ id, spaceId })
  const ids = (list: unknown[]) => list.map(i => (i as { id: string }).id)
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })
  afterEach(() => { vi.restoreAllMocks() })

  it('a workspace folder that does not exist reads as empty and is created', async () => {
    const data = path.join(dir, 'fresh')
    expect(await createSpaceStore(data).loadAllDataFromDisk()).toEqual({ exists: false, spaces: [], issues: [] })
    expect(await exists(path.join(data, 'spaces'))).toBe(true)
  })

  it('saving an empty workspace writes an empty manifest and loads back empty', async () => {
    const store = createSpaceStore(dir)
    const result = await store.saveAllDataToDisk([], [])
    expect(result.counts).toEqual({ spaces: 0, issues: 0, spaceFiles: 0 })
    const loaded = await store.loadAllDataFromDisk()
    expect(loaded.spaces).toEqual([])
    expect(loaded.issues).toEqual([])
  })

  it('a ticket whose space is gone is kept in the orphans file and still loads', async () => {
    const store = createSpaceStore(dir)
    await store.saveAllDataToDisk([space(1, 'AAA')], [ticket('t1', 1), ticket('t2', 99), ticket('t3')])
    const orphans = JSON.parse(await fs.readFile(path.join(dir, 'spaces', '_orphans.json'), 'utf-8'))
    expect(ids(orphans.issues)).toEqual(['t2', 't3'])
    expect(ids((await store.loadAllDataFromDisk()).issues).sort()).toEqual(['t1', 't2', 't3'])
  })

  it('the orphans file is removed once no ticket is orphaned', async () => {
    const store = createSpaceStore(dir)
    await store.saveAllDataToDisk([space(1, 'AAA')], [ticket('t2', 99)])
    await store.saveAllDataToDisk([space(1, 'AAA')], [ticket('t1', 1)])
    expect(await exists(path.join(dir, 'spaces', '_orphans.json'))).toBe(false)
  })

  it('deleting a space removes its file', async () => {
    const store = createSpaceStore(dir)
    await store.saveAllDataToDisk([space(1, 'AAA'), space(2, 'BBB')], [])
    await store.saveAllDataToDisk([space(1, 'AAA')], [])
    expect(await fs.readdir(path.join(dir, 'spaces'))).toEqual(['AAA.json'])
  })

  it('a corrupt space file loses only that space tickets, not the other spaces', async () => {
    const store = createSpaceStore(dir)
    await store.saveAllDataToDisk([space(1, 'AAA'), space(2, 'BBB')], [ticket('a', 1), ticket('b', 2)])
    await fs.writeFile(path.join(dir, 'spaces', 'AAA.json'), '{broken')
    const loaded = await store.loadAllDataFromDisk()
    expect(loaded.spaces).toHaveLength(2)
    expect(ids(loaded.issues)).toEqual(['b'])
  })

  it('a corrupt manifest falls back to the consolidated workspace file', async () => {
    const store = createSpaceStore(dir)
    await store.saveAllDataToDisk([space(1, 'AAA')], [ticket('a', 1)])
    await fs.writeFile(path.join(dir, 'spaces.json'), 'not json')
    const loaded = await store.loadAllDataFromDisk()
    expect(loaded.spaces).toHaveLength(1)
    expect(loaded.issues).toHaveLength(1)
  })

  it('a corrupt manifest and a corrupt consolidated file read as an empty workspace', async () => {
    await fs.mkdir(path.join(dir, 'spaces'))
    await fs.writeFile(path.join(dir, 'spaces.json'), '{')
    await fs.writeFile(path.join(dir, 'lira-workspace.json'), '{')
    expect(await createSpaceStore(dir).loadAllDataFromDisk()).toEqual({ exists: false, spaces: [], issues: [] })
  })

  it('a manifest with no spaces list loads as an empty workspace', async () => {
    await fs.mkdir(path.join(dir, 'spaces'))
    await fs.writeFile(path.join(dir, 'spaces.json'), JSON.stringify({ version: '2.0.0' }))
    const loaded = await createSpaceStore(dir).loadAllDataFromDisk()
    expect(loaded.spaces).toEqual([])
    expect(loaded.issues).toEqual([])
  })

  it('a space file holding a bare list or a wrong shape still loads without crashing', async () => {
    const store = createSpaceStore(dir)
    await store.saveAllDataToDisk([space(1, 'AAA'), space(2, 'BBB')], [])
    await fs.writeFile(path.join(dir, 'spaces', 'AAA.json'), JSON.stringify([{ id: 'x', spaceId: 1 }]))
    await fs.writeFile(path.join(dir, 'spaces', 'BBB.json'), JSON.stringify({ issues: 'nope' }))
    expect((await store.loadAllDataFromDisk()).issues).toEqual([{ id: 'x', spaceId: 1 }])
  })

  it('a space key that tries to leave the folder is written inside it', async () => {
    await createSpaceStore(dir).saveAllDataToDisk([space(1, '../../evil')], [])
    expect(await exists(path.join(dir, '..', 'evil.json'))).toBe(false)
    for (const f of await fs.readdir(path.join(dir, 'spaces'))) expect(f.includes('..')).toBe(false)
  })

  it('a save started during a load waits for it and the load sees complete files', async () => {
    const store = createSpaceStore(dir)
    await store.saveAllDataToDisk([space(1, 'AAA')], [ticket('a', 1)])
    const loading = store.loadAllDataFromDisk()
    const saving = store.saveAllDataToDisk([space(1, 'AAA')], [ticket('a', 1), ticket('b', 1)])
    expect((await loading).issues).toHaveLength(1)
    await saving
    expect((await store.loadAllDataFromDisk()).issues).toHaveLength(2)
  })
})
