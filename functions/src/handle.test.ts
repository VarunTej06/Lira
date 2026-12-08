import { describe, expect, it, vi } from 'vitest';
import type { ScanConfig } from './config';
import { type Deps, type Log, handleScanEvent } from './handle';
import type { BlobOps } from './quarantine';

const config: ScanConfig = { accountHost: 'acct.blob.core.windows.net', accountUrl: 'https://acct.blob.core.windows.net', apiBaseUrl: 'https://api.example.invalid', audience: 'api://x' };
const event = (scanResultType: string, blobUri = 'https://acct.blob.core.windows.net/attachments/o/1/a') => ({ id: 'e1', eventType: 'Microsoft.Security.MalwareScanningResult', data: { blobUri, scanResultType } });

function setup(status = 204) {
  const log: Log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const fetchFn = vi.fn(async () => new Response(null, { status })) as unknown as typeof fetch;
  const poller = { poll: async () => {}, isDone: () => true, getResult: () => ({ copyStatus: 'success' }) };
  const blob: BlobOps = { url: 'u', exists: async () => true, beginCopyFromURL: vi.fn(async () => poller), deleteIfExists: vi.fn(async () => ({})) };
  const deps: Deps = { openBlob: () => blob, getToken: async () => 't', fetch: fetchFn, quarantine: { pollMs: 0, maxPolls: 1 } };
  return { log, fetchFn, blob, deps };
}
const body = (f: typeof fetch) => JSON.parse(String(vi.mocked(f).mock.calls[0][1]?.body));

describe('handleScanEvent', () => {
  it('reports a clean file without touching storage', async () => {
    const { log, fetchFn, blob, deps } = setup();
    await handleScanEvent(event('No threats found'), config, deps, log);
    expect(body(fetchFn)).toEqual({ blobPath: 'o/1/a', verdict: 'clean', eventId: 'e1' });
    expect(blob.beginCopyFromURL).not.toHaveBeenCalled();
  });
  it('quarantines a malicious file, then reports it', async () => {
    const { log, fetchFn, blob, deps } = setup();
    await handleScanEvent(event('Malicious'), config, deps, log);
    expect(blob.beginCopyFromURL).toHaveBeenCalled();
    expect(body(fetchFn).verdict).toBe('malicious');
  });
  it('reports an error result as failed', async () => {
    const { log, fetchFn, deps } = setup();
    await handleScanEvent(event('Not Scanned'), config, deps, log);
    expect(body(fetchFn).verdict).toBe('failed');
  });
  it('ignores a foreign event with a warning and no call', async () => {
    const { log, fetchFn, deps } = setup();
    await handleScanEvent(event('Malicious', 'https://other.blob.core.windows.net/attachments/o/1/a'), config, deps, log);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(log.warn).toHaveBeenCalledWith('scan event ignored', { reason: 'foreign' });
  });
  it('does not log the blob path', async () => {
    const { log, deps } = setup();
    await handleScanEvent(event('Malicious'), config, deps, log);
    const logged = JSON.stringify([vi.mocked(log.info).mock.calls, vi.mocked(log.warn).mock.calls]);
    expect(logged).not.toContain('o/1/a');
  });
  it('does not report when quarantine fails, so the event is retried', async () => {
    const { log, fetchFn, blob, deps } = setup();
    vi.mocked(blob.beginCopyFromURL).mockRejectedValue(new Error('denied'));
    await expect(handleScanEvent(event('Malicious'), config, deps, log)).rejects.toThrow('denied');
    expect(fetchFn).not.toHaveBeenCalled();
  });
  it('returns on 404 and 401 without throwing', async () => {
    for (const status of [404, 401]) {
      const { log, deps } = setup(status);
      await expect(handleScanEvent(event('No threats found'), config, deps, log)).resolves.toBeUndefined();
    }
  });
  it('throws on a 500 so Event Grid retries', async () => {
    const { log, deps } = setup(500);
    await expect(handleScanEvent(event('No threats found'), config, deps, log)).rejects.toThrow(/500/);
  });
});
