import { describe, expect, it } from 'vitest';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { LIMITS, readImportFiles, skippedPath, unzipImport } from './importFiles';

const MB = 1024 * 1024;
const zip = (entries: Record<string, string>): Uint8Array => zipSync(Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, strToU8(v)])) as Zippable);
const asFile = (name: string, body: Uint8Array | string, path = name) => {
  const f = new File([typeof body === 'string' ? body : new Uint8Array(body)], name);
  Object.defineProperty(f, 'webkitRelativePath', { value: path });
  return f;
};
const ws = JSON.stringify({ spaces: [{ id: 1, key: 'AAA', name: 'A' }], issues: [] });

describe('paths the importer never reads', () => {
  it('skips folders, backups, the secrets folder, and paths that climb out or start at the root', () => {
    for (const p of ['data/', 'old.json.bak', 'private/keys.json', 'data/private/keys.json', '../x.json', 'a/../../x.json', '/etc/x.json', 'a\\..\\x.json']) expect(skippedPath(p)).toBe(true);
    for (const p of ['lira-workspace.json', 'data/spaces/AAA.json', 'privateer.json']) expect(skippedPath(p)).toBe(false);
  });
});

describe('unzipping an export', () => {
  it('returns the JSON files inside, with their paths, and leaves out folders, secrets, backups, other files and climbing paths', () => {
    const r = unzipImport('w.zip', zip({ 'data/': '', 'data/lira-workspace.json': ws, 'data/private/keys.json': '{}', 'data/notes.txt': 'hi', 'data/old.json.bak': '{}', '../evil.json': '{}' }), LIMITS.totalBytes);
    expect(r).toEqual({ ok: true, files: [{ name: 'data/lira-workspace.json', text: ws }], bytes: ws.length });
  });

  it('edge case: refuses a zip with more files than the cap, before reading them', () => {
    const many = Object.fromEntries(Array.from({ length: LIMITS.zipEntries + 1 }, (_, i) => [`f${i}.json`, '{}']));
    expect(unzipImport('many.zip', zip(many), LIMITS.totalBytes)).toEqual({ ok: false, message: 'many.zip holds more than 2,000 files.' });
  });

  it('edge case: stops a zip bomb once what it unpacks passes the cap, whatever the zip claims', () => {
    const bomb = zipSync({ 'big.json': new Uint8Array(3 * MB) });
    expect(unzipImport('bomb.zip', bomb, 2 * MB)).toEqual({ ok: false, message: 'bomb.zip unpacks to more than 200 MB.' });
  });

  it('edge case: refuses a zip over the size cap without opening it', () => {
    const r = unzipImport('huge.zip', new Uint8Array(LIMITS.zipBytes + 1), LIMITS.totalBytes);
    expect(r).toEqual({ ok: false, message: 'huge.zip is larger than 50 MB.' });
  });

  it('error case: says a damaged zip or a file that is not a zip cannot be read', () => {
    const damaged = zip({ 'a.json': ws.repeat(50) });
    damaged.fill(0xff, 40, 80);
    expect(unzipImport('d.zip', damaged, LIMITS.totalBytes)).toEqual({ ok: false, message: 'd.zip is damaged and could not be read (a.json).' });
    expect(unzipImport('t.zip', strToU8('not a zip'), LIMITS.totalBytes)).toEqual({ ok: false, message: 't.zip is not a zip file.' });
  });
});

describe('reading what was picked', () => {
  it('reads JSON files and the JSON inside a zip together, and leaves out what it never reads', async () => {
    const r = await readImportFiles([asFile('w.zip', zip({ 'spaces/AAA.json': ws })), asFile('projects.json', '{"entries":{}}'), asFile('k.json', '{}', 'data/private/k.json'), asFile('a.json.bak', '{}'), asFile('n.txt', 'x')]);
    expect(r.files.map(f => f.name)).toEqual(['spaces/AAA.json', 'projects.json']);
    expect(r.refused).toEqual([]);
  });

  it('edge case: refuses one file over the per-file cap, and everything when the total is over the cap', async () => {
    const big = asFile('big.json', 'x'); Object.defineProperty(big, 'size', { value: LIMITS.fileBytes + 1 });
    const one = await readImportFiles([big, asFile('ok.json', ws)]);
    expect(one).toEqual({ files: [{ name: 'ok.json', text: ws }], refused: ['big.json is larger than 50 MB.'] });
    const many = Array.from({ length: 5 }, (_, i) => { const f = asFile(`f${i}.json`, '{}'); Object.defineProperty(f, 'size', { value: 45 * MB }); return f; });
    expect(await readImportFiles(many)).toEqual({ files: [], refused: ['The files chosen come to more than 200 MB. Choose fewer.'] });
  });

  it('error case: lists a damaged zip as refused and still reads the other files', async () => {
    const r = await readImportFiles([asFile('bad.zip', 'PK not really'), asFile('ok.json', ws)]);
    expect(r.files.map(f => f.name)).toEqual(['ok.json']);
    expect(r.refused).toHaveLength(1);
    expect(r.refused[0]).toContain('bad.zip');
  });
});
