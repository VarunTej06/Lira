import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { putFile } from './putFile';

class FakeXhr {
  static last: FakeXhr;
  method = ''; url = ''; status = 0; timeout = 0; sent: unknown;
  headers: Record<string, string> = {};
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null; onerror: (() => void) | null = null; ontimeout: (() => void) | null = null; onabort: (() => void) | null = null;
  constructor() { FakeXhr.last = this; }
  open(method: string, url: string) { this.method = method; this.url = url; }
  setRequestHeader(name: string, value: string) { this.headers[name] = value; }
  send(body: unknown) { this.sent = body; }
}
beforeEach(() => { vi.stubGlobal('XMLHttpRequest', FakeXhr); });
afterEach(() => { vi.unstubAllGlobals(); });

const blob = new Blob(['abc']);

describe('sending a file to storage', () => {
  it('puts the file to the address with the headers given, and a time limit', () => {
    void putFile('https://store/x?sig=1', { 'x-ms-blob-type': 'BlockBlob' }, blob, undefined, 5000);
    const x = FakeXhr.last;
    expect([x.method, x.url, x.headers, x.timeout, x.sent]).toEqual(['PUT', 'https://store/x?sig=1', { 'x-ms-blob-type': 'BlockBlob' }, 5000, blob]);
  });

  it('reports real progress as a percentage and ends at 100 on success', async () => {
    const seen: number[] = [];
    const done = putFile('u', {}, blob, p => seen.push(p));
    const x = FakeXhr.last;
    x.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 });
    x.upload.onprogress?.({ lengthComputable: false, loaded: 2, total: 0 });
    x.status = 201; x.onload?.();
    expect(await done).toEqual({ ok: true, status: 201 });
    expect(seen).toEqual([25, 100]);
  });

  it('reports a refusal by storage with its status and no 100 percent', async () => {
    const seen: number[] = [];
    const done = putFile('u', {}, blob, p => seen.push(p));
    FakeXhr.last.status = 403; FakeXhr.last.onload?.();
    expect(await done).toEqual({ ok: false, status: 403 });
    expect(seen).toEqual([]);
  });

  it('fails with status 0 when the link drops, stalls past the time limit, or is cancelled', async () => {
    for (const event of ['onerror', 'ontimeout', 'onabort'] as const) {
      const done = putFile('u', {}, blob);
      FakeXhr.last[event]?.();
      expect(await done).toEqual({ ok: false, status: 0 });
    }
  });
});
