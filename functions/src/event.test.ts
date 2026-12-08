import { describe, expect, it } from 'vitest';
import { checkEvent } from './event';

const HOST = 'acct.blob.core.windows.net';
const event = (blobUri: string, scanResultType = 'No threats found') => ({
  id: 'evt-1', eventType: 'Microsoft.Security.MalwareScanningResult', data: { blobUri, scanResultType, eTag: '0x1' },
});
const uri = (path: string) => `https://${HOST}/attachments/${path}`;

describe('checkEvent', () => {
  it('accepts a clean result and returns the path inside the container', () => {
    expect(checkEvent(event(uri('org1/12/abc')), HOST)).toEqual({ ok: true, eventId: 'evt-1', blobPath: 'org1/12/abc', scanResultType: 'No threats found' });
  });
  it('accepts a malicious result', () => {
    const r = checkEvent(event(uri('o/1/a'), 'Malicious'), HOST);
    expect(r.ok && r.scanResultType).toBe('Malicious');
  });
  it('accepts an error result so it can be reported as failed', () => {
    expect(checkEvent(event(uri('o/1/a'), 'Error'), HOST).ok).toBe(true);
  });
  it('decodes an encoded path', () => {
    const r = checkEvent(event(uri('o/1/a%20b')), HOST);
    expect(r.ok && r.blobPath).toBe('o/1/a b');
  });
  it('refuses a foreign storage account', () => {
    expect(checkEvent(event('https://evil.blob.core.windows.net/attachments/o/1/a'), HOST)).toEqual({ ok: false, reason: 'foreign' });
  });
  it('refuses a look-alike host', () => {
    expect(checkEvent(event(`https://${HOST}.evil.example/attachments/o/1/a`), HOST)).toEqual({ ok: false, reason: 'foreign' });
  });
  it('refuses a plain http address', () => {
    expect(checkEvent(event(`http://${HOST}/attachments/o/1/a`), HOST)).toEqual({ ok: false, reason: 'foreign' });
  });
  it('refuses another container, including the quarantine', () => {
    expect(checkEvent(event(`https://${HOST}/quarantine/o/1/a`), HOST)).toEqual({ ok: false, reason: 'foreign' });
  });
  it('refuses a container with no blob path', () => {
    expect(checkEvent(event(`https://${HOST}/attachments`), HOST)).toEqual({ ok: false, reason: 'foreign' });
  });
  it('refuses path traversal, plain or encoded', () => {
    expect(checkEvent(event(uri('o/../x')), HOST).ok).toBe(false);
    expect(checkEvent(event(uri('o/%2e%2e/x')), HOST).ok).toBe(false);
    expect(checkEvent(event(uri('o/%2E%2E%2Fx')), HOST).ok).toBe(false);
  });
  it('refuses empty segments, backslashes and bad encoding', () => {
    expect(checkEvent(event(uri('o//x')), HOST).ok).toBe(false);
    expect(checkEvent(event(uri('o%5Cx')), HOST).ok).toBe(false);
    expect(checkEvent(event(uri('o/%E0%A4%A')), HOST).ok).toBe(false);
  });
  it('refuses a decoded path over 1024 characters', () => {
    expect(checkEvent(event(uri('a'.repeat(1025))), HOST).ok).toBe(false);
    expect(checkEvent(event(uri('a'.repeat(1024))), HOST).ok).toBe(true);
  });
  it('rejects malformed events', () => {
    for (const bad of [null, 'text', {}, { id: 'x' }, { ...event(uri('o/1/a')), eventType: 'Other' }, { ...event(uri('o/1/a')), data: {} }, event('not a url')]) {
      expect(checkEvent(bad, HOST)).toEqual({ ok: false, reason: 'malformed' });
    }
  });
});
