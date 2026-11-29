import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { isStoreFile, readStore, storePath, writeStore } from './diskStore.ts'

const exists = (file: string) => fs.access(file).then(() => true, () => false)

let dir: string
beforeEach(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dash-')) })
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }) })

const dashboards = [{ id: 'dash-1', name: 'Sprint health', scenario: 'sprint-health', widgets: [{ id: 'w1', type: 'stat', title: 'Open' }], goals: [], filters: { spaceIds: [], sprint: 'current' } }]

describe('Dashboards on disk (data/dashboards.json)', () => {
  it('dashboards is one of the files the store knows', () => {
    expect(isStoreFile('dashboards')).toBe(true)
    expect(storePath(dir, 'dashboards')).toBe(path.join(dir, 'dashboards.json'))
  })

  it('writes the dashboards to their own file and reads them back unchanged', async () => {
    const written = await writeStore(dir, { dashboards: { lira_dashboards: dashboards } })
    expect(written).toEqual(['dashboards'])
    expect(await exists(path.join(dir, 'dashboards.json'))).toBe(true)
    expect((await readStore(dir)).dashboards).toEqual({ lira_dashboards: dashboards })
  })

  it('saving the same dashboards again does not touch the file', async () => {
    await writeStore(dir, { dashboards: { lira_dashboards: dashboards } })
    const before = (await fs.stat(path.join(dir, 'dashboards.json'))).mtimeMs
    const again = await writeStore(dir, { dashboards: { lira_dashboards: dashboards } })
    expect(again).toEqual([])
    expect((await fs.stat(path.join(dir, 'dashboards.json'))).mtimeMs).toBe(before)
  })

  it('keeps the keys in a fixed order so the file only changes when the dashboards do', async () => {
    await writeStore(dir, { dashboards: { lira_dashboards: [{ name: 'b', id: 'x', widgets: [] }] } })
    const text = await fs.readFile(path.join(dir, 'dashboards.json'), 'utf-8')
    expect(text.indexOf('"id"')).toBeLessThan(text.indexOf('"name"'))
  })

  it('refuses data with reserved keys (prototype pollution)', async () => {
    await expect(writeStore(dir, { dashboards: JSON.parse('{"__proto__": {"x": 1}}') })).rejects.toThrow()
  })

  it('a damaged file is skipped, not a crash', async () => {
    await fs.writeFile(path.join(dir, 'dashboards.json'), '{ not json')
    expect((await readStore(dir)).dashboards).toBeUndefined()
  })

  it('edge: reading a folder with no dashboards file returns nothing, not an error', async () => {
    expect(await readStore(dir)).toEqual({})
  })

  it('edge: reading a data folder that does not exist returns nothing, not an error', async () => {
    expect(await readStore(path.join(dir, 'never-created'))).toEqual({})
  })

  it('edge: a file holding a list instead of an object is skipped', async () => {
    await fs.writeFile(path.join(dir, 'dashboards.json'), '[1, 2, 3]')
    expect((await readStore(dir)).dashboards).toBeUndefined()
  })

  it('edge: a file whose entries are not an object is skipped', async () => {
    await fs.writeFile(path.join(dir, 'dashboards.json'), JSON.stringify({ version: 1, entries: 'oops' }))
    expect((await readStore(dir)).dashboards).toBeUndefined()
  })

  it('edge: an empty file is skipped and the next save repairs it', async () => {
    await fs.writeFile(path.join(dir, 'dashboards.json'), '')
    expect((await readStore(dir)).dashboards).toBeUndefined()
    expect(await writeStore(dir, { dashboards: { lira_dashboards: dashboards } })).toEqual(['dashboards'])
    expect((await readStore(dir)).dashboards).toEqual({ lira_dashboards: dashboards })
  })

  it('edge: a damaged dashboards file does not hide the other files', async () => {
    await writeStore(dir, { teams: { t: 1 } })
    await fs.writeFile(path.join(dir, 'dashboards.json'), '{ not json')
    expect(await readStore(dir)).toEqual({ teams: { t: 1 } })
  })

  it('error: a reserved key nested deep in the dashboards is refused and nothing is written', async () => {
    const hostile = JSON.parse('{"lira_dashboards": [{"filters": {"__proto__": {"admin": true}}}]}')
    await expect(writeStore(dir, { dashboards: hostile })).rejects.toThrow(/reserved key/)
    expect(await exists(path.join(dir, 'dashboards.json'))).toBe(false)
  })

  it('error: a hostile file in the same save stops the good one too (all or nothing)', async () => {
    const hostile = JSON.parse('{"constructor": {"prototype": {"x": 1}}}')
    await expect(writeStore(dir, { dashboards: { lira_dashboards: dashboards }, teams: hostile })).rejects.toThrow()
    expect(await exists(path.join(dir, 'dashboards.json'))).toBe(false)
  })

  it('edge: removing every dashboard rewrites the file instead of keeping the old ones', async () => {
    await writeStore(dir, { dashboards: { lira_dashboards: dashboards } })
    expect(await writeStore(dir, { dashboards: { lira_dashboards: [] } })).toEqual(['dashboards'])
    expect((await readStore(dir)).dashboards).toEqual({ lira_dashboards: [] })
  })

  it('edge: a save with a null entry list writes nothing', async () => {
    expect(await writeStore(dir, { dashboards: null as unknown as Record<string, unknown> })).toEqual([])
    expect(await exists(path.join(dir, 'dashboards.json'))).toBe(false)
  })

  it('edge: a save that starts during a read waits for it, and the read sees the old complete file', async () => {
    await writeStore(dir, { dashboards: { lira_dashboards: dashboards } })
    const reading = readStore(dir)
    const saving = writeStore(dir, { dashboards: { lira_dashboards: [] } })
    expect((await reading).dashboards).toEqual({ lira_dashboards: dashboards })
    await saving
    expect((await readStore(dir)).dashboards).toEqual({ lira_dashboards: [] })
  })
})
