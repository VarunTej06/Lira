import { Unzip, UnzipInflate, type UnzipFile } from 'fflate';
import type { PickedFile } from './importWorkspace';

const MB = 1024 * 1024;
/** What one import may bring in. A zip is unpacked in the browser, so these keep a hostile or mistaken file from filling its memory. */
export const LIMITS = { zipBytes: 50 * MB, zipEntries: 2000, fileBytes: 50 * MB, totalBytes: 200 * MB } as const;
/** Small pieces, so a zip bomb is stopped after a little more than the cap instead of after it has filled memory. */
const PIECE = 64 * 1024;

/** Paths never read: folders, backups, the secrets folder, and a path that climbs out of the folder or starts at the root. */
export const skippedPath = (path: string): boolean =>
  path.endsWith('/') || path.endsWith('.bak') || path.startsWith('/') || path.split(/[\\/]/).some(part => part === '..' || part === 'private');

export type Unzipped = { ok: true; files: PickedFile[]; bytes: number } | { ok: false; message: string };

/**
 * The JSON files inside a zip, unpacked here in the browser. `budget` is how many bytes may still be unpacked: the sizes a zip
 * claims are not trusted, so what is really unpacked is counted while it is inflated and the reading stops at the cap.
 */
export function unzipImport(name: string, data: Uint8Array, budget: number): Unzipped {
  if (data.length > LIMITS.zipBytes) return { ok: false, message: `${name} is larger than 50 MB.` };
  if (data[0] !== 0x50 || data[1] !== 0x4b) return { ok: false, message: `${name} is not a zip file.` };
  const files: PickedFile[] = [];
  let entries = 0; let bytes = 0; let stop = '';
  const read = (file: UnzipFile) => {
    const decoder = new TextDecoder(); let text = '';
    file.ondata = (error, chunk, final) => {
      if (stop) return;
      if (error) { stop = `${name} is damaged and could not be read (${file.name}).`; return; }
      bytes += chunk.length;
      if (bytes > budget) { stop = `${name} unpacks to more than 200 MB.`; file.terminate(); return; }
      text += decoder.decode(chunk, { stream: !final });
      if (final) files.push({ name: file.name, text });
    };
    try { file.start(); } catch { stop = `${name} uses a kind of compression that cannot be read (${file.name}).`; }
  };
  const unzip = new Unzip(file => {
    if (stop) return;
    if (++entries > LIMITS.zipEntries) { stop = `${name} holds more than 2,000 files.`; return; }
    if (!skippedPath(file.name) && file.name.endsWith('.json')) read(file);
  });
  unzip.register(UnzipInflate);
  for (let at = 0; at < data.length && !stop; at += PIECE) unzip.push(data.subarray(at, at + PIECE), at + PIECE >= data.length);
  if (stop) return { ok: false, message: stop };
  return entries === 0 ? { ok: false, message: `${name} is empty or damaged.` } : { ok: true, files, bytes };
}

const pathOf = (file: File): string => (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;

/**
 * Reads what the person picked (JSON files, a data folder, or zips of them) into files for `parseImportFiles`. A file over the cap
 * is refused with a reason and the rest are read; a choice over the total cap is refused as a whole, before anything is read.
 */
export async function readImportFiles(list: readonly File[]): Promise<{ files: PickedFile[]; refused: string[] }> {
  const picked = list.filter(f => !skippedPath(pathOf(f)) && /\.(json|zip)$/i.test(f.name));
  if (picked.reduce((n, f) => n + f.size, 0) > LIMITS.totalBytes) return { files: [], refused: ['The files chosen come to more than 200 MB. Choose fewer.'] };
  const files: PickedFile[] = []; const refused: string[] = [];
  let budget: number = LIMITS.totalBytes;
  for (const file of picked) {
    if (file.size > LIMITS.fileBytes) refused.push(`${file.name} is larger than 50 MB.`);
    else if (file.size > budget) refused.push(`${file.name} was left out: with the zips unpacked, the files come to more than 200 MB.`);
    else if (/\.zip$/i.test(file.name)) {
      const r = unzipImport(file.name, new Uint8Array(await file.arrayBuffer()), budget);
      if (r.ok) { files.push(...r.files); budget -= r.bytes; } else refused.push(r.message);
    } else { files.push({ name: file.name, text: await file.text() }); budget -= file.size; }
  }
  return { files, refused };
}
