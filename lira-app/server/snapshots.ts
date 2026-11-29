/**
 * Weekly dashboard snapshots: Markdown files in <data>/snapshots. Kept free of Vite imports so they can be unit-tested.
 * Only plain file names are accepted (letters, digits and dashes, ending in .md), so a request can never reach outside the folder.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { must } from '../src/utils/must.ts'

export const SNAPSHOT_MAX_BYTES = 1024 * 1024

const snapshotsDir = (dataDir: string) => path.join(dataDir, 'snapshots')

/** A safe file name from whatever was asked for. */
export function safeSnapshotName(name: unknown): string | undefined {
  if (typeof name !== 'string') return undefined
  const base = must(name.split(/[\\/]/).pop()).toLowerCase().replace(/\.md$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
  return base ? `${base}.md` : undefined
}

export const isSnapshotFile = (file: unknown): file is string => typeof file === 'string' && /^[a-z0-9][a-z0-9-]{0,80}\.md$/.test(file)

export async function saveSnapshot(dataDir: string, name: unknown, markdown: unknown): Promise<{ file: string } | undefined> {
  const file = safeSnapshotName(name)
  if (!file || typeof markdown !== 'string' || markdown.length === 0 || Buffer.byteLength(markdown) > SNAPSHOT_MAX_BYTES) return undefined
  const dir = snapshotsDir(dataDir)
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, file), markdown, 'utf-8')
  return { file }
}

export async function listSnapshots(dataDir: string): Promise<{ file: string; size: number; modified: string }[]> {
  try {
    const files = (await fs.readdir(snapshotsDir(dataDir))).filter(isSnapshotFile)
    const listed = await Promise.all(files.map(async file => { const st = await fs.stat(path.join(snapshotsDir(dataDir), file)); return { file, size: st.size, modified: st.mtime.toISOString() } }))
    return listed.sort((a, b) => b.modified.localeCompare(a.modified))
  } catch { return [] }
}

export async function readSnapshot(dataDir: string, file: unknown): Promise<string | undefined> {
  if (!isSnapshotFile(file)) return undefined
  try { return await fs.readFile(path.join(snapshotsDir(dataDir), file), 'utf-8') } catch { return undefined }
}
