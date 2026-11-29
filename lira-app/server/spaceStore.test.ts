// @vitest-environment node
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSpaceStore } from './diskStore.ts'

const exists = (file: string) => fs.access(file).then(() => true, () => false)

let dir: string
beforeEach(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lira-spaces-')) })
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }) })

const spaceA = { id: 1, key: 'AAA', name: 'A' }
const spaceB = { id: 2, key: 'BBB', name: 'B' }
const issue = (id: number, spaceId: number, title = 't') => ({ id, spaceId, key: `K-${id}`, title })
const mtime = async (f: string) => (await fs.stat(path.join(dir, f))).mtimeMs
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

describe('space store', () => {
  it('writes one file per space plus manifest and snapshot, and loads them back', async () => {
    const s = createSpaceStore(dir)
    await s.saveAllDataToDisk([spaceA, spaceB], [issue(1, 1), issue(2, 2)])
    expect(await exists(path.join(dir, 'spaces', 'AAA.json'))).toBe(true)
    expect(await exists(path.join(dir, 'spaces', 'BBB.json'))).toBe(true)
    expect(await exists(path.join(dir, 'spaces.json'))).toBe(true)
    expect(await exists(path.join(dir, 'lira-workspace.json'))).toBe(true)
    const loaded = await s.loadAllDataFromDisk()
    expect(loaded.spaces.map((x: { key: string }) => x.key)).toEqual(['AAA', 'BBB'])
    expect(loaded.issues).toHaveLength(2)
  })

  it('rewrites only the space that changed', async () => {
    const s = createSpaceStore(dir)
    await s.saveAllDataToDisk([spaceA, spaceB], [issue(1, 1), issue(2, 2)])
    const a0 = await mtime('spaces/AAA.json')
    const b0 = await mtime('spaces/BBB.json')
    await wait(30)
    await s.saveAllDataToDisk([spaceA, spaceB], [issue(1, 1), issue(2, 2, 'renamed')])
    expect(await mtime('spaces/AAA.json')).toBe(a0)
    expect(await mtime('spaces/BBB.json')).toBeGreaterThan(b0)
  })

  it('touches nothing when nothing changed', async () => {
    const s = createSpaceStore(dir)
    await s.saveAllDataToDisk([spaceA], [issue(1, 1)])
    const before = await Promise.all(['spaces/AAA.json', 'spaces.json', 'lira-workspace.json'].map(mtime))
    await wait(30)
    await s.saveAllDataToDisk([spaceA], [issue(1, 1)])
    expect(await Promise.all(['spaces/AAA.json', 'spaces.json', 'lira-workspace.json'].map(mtime))).toEqual(before)
  })

  it('removes the file of a deleted space and keeps orphan tickets', async () => {
    const s = createSpaceStore(dir)
    await s.saveAllDataToDisk([spaceA, spaceB], [issue(1, 1), issue(2, 2)])
    await s.saveAllDataToDisk([spaceA], [issue(1, 1), issue(9, 99)])
    expect(await exists(path.join(dir, 'spaces', 'BBB.json'))).toBe(false)
    expect(await exists(path.join(dir, 'spaces', '_orphans.json'))).toBe(true)
    expect((await s.loadAllDataFromDisk()).issues).toHaveLength(2)
  })
})

describe('space store: loading and saving in detail', () => {
  const readJson = async (...parts: string[]) => JSON.parse(await fs.readFile(path.join(dir, ...parts), 'utf-8'))

  it('keeps tickets whose space was removed in an orphans file, and loads them back', async () => {
    const s = createSpaceStore(dir)
    await s.saveAllDataToDisk([spaceA], [issue(1, 1), issue(2, 77), issue(3, 78)])
    const orphans = await readJson('spaces', '_orphans.json')
    expect(orphans.count).toBe(2)
    expect(orphans.issues.map((i: { id: number }) => i.id)).toEqual([2, 3])
    expect((await s.loadAllDataFromDisk()).issues.map(i => (i as { id: number }).id).sort()).toEqual([1, 2, 3])
  })

  it('removes the orphans file once no ticket is orphaned any more', async () => {
    const s = createSpaceStore(dir)
    await s.saveAllDataToDisk([spaceA], [issue(1, 1), issue(2, 77)])
    expect(await exists(path.join(dir, 'spaces', '_orphans.json'))).toBe(true)
    await s.saveAllDataToDisk([spaceA], [issue(1, 1)])
    expect(await exists(path.join(dir, 'spaces', '_orphans.json'))).toBe(false)
  })

  it('writes a manifest that lists each space with its ticket count and file', async () => {
    const s = createSpaceStore(dir)
    await s.saveAllDataToDisk([spaceA, spaceB], [issue(1, 1), issue(2, 1), issue(3, 2)])
    const manifest = await readJson('spaces.json')
    expect(manifest.spaceCount).toBe(2)
    expect(manifest.totalIssueCount).toBe(3)
    expect(manifest.spaces.map((x: { key: string; issueCount: number; file: string }) => [x.key, x.issueCount, x.file])).toEqual([
      ['AAA', 2, 'spaces/AAA.json'], ['BBB', 1, 'spaces/BBB.json'],
    ])
  })

  it('reports what it saved', async () => {
    const result = await createSpaceStore(dir).saveAllDataToDisk([spaceA, spaceB], [issue(1, 1)])
    expect(result).toMatchObject({ success: true, counts: { spaces: 2, issues: 1, spaceFiles: 2 } })
  })

  it('reads a space file that is a bare list of tickets', async () => {
    const s = createSpaceStore(dir)
    await s.saveAllDataToDisk([spaceA], [])
    await fs.writeFile(path.join(dir, 'spaces', 'AAA.json'), JSON.stringify([issue(5, 1), issue(6, 1)]))
    expect((await s.loadAllDataFromDisk()).issues).toHaveLength(2)
  })

  it('skips a space file it cannot read and still loads the others', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const s = createSpaceStore(dir)
    await s.saveAllDataToDisk([spaceA, spaceB], [issue(1, 1), issue(2, 2)])
    await fs.writeFile(path.join(dir, 'spaces', 'AAA.json'), '{ broken')
    const loaded = await s.loadAllDataFromDisk()
    expect(loaded.spaces).toHaveLength(2)
    expect(loaded.issues.map(i => (i as { id: number }).id)).toEqual([2])
    vi.restoreAllMocks()
  })

  it('migrates the old single workspace file into one file per space the first time it is read', async () => {
    await fs.writeFile(path.join(dir, 'lira-workspace.json'), JSON.stringify({ version: '1', spaces: [spaceA, spaceB], issues: [issue(1, 1), issue(2, 2)] }))
    const loaded = await createSpaceStore(dir).loadAllDataFromDisk()
    expect(loaded.spaces).toHaveLength(2)
    expect(await exists(path.join(dir, 'spaces', 'AAA.json'))).toBe(true)
    expect(await exists(path.join(dir, 'spaces', 'BBB.json'))).toBe(true)
    expect(await exists(path.join(dir, 'spaces.json'))).toBe(true)
  })

  it('says there is nothing yet when no data exists', async () => {
    expect(await createSpaceStore(dir).loadAllDataFromDisk()).toEqual({ exists: false, spaces: [], issues: [] })
  })

  it('falls back to the old file when the manifest cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await fs.mkdir(path.join(dir, 'spaces'), { recursive: true })
    await fs.writeFile(path.join(dir, 'spaces.json'), 'not json')
    await fs.writeFile(path.join(dir, 'lira-workspace.json'), JSON.stringify({ spaces: [spaceA], issues: [issue(1, 1)] }))
    expect((await createSpaceStore(dir).loadAllDataFromDisk()).issues).toHaveLength(1)
    vi.restoreAllMocks()
  })
})

