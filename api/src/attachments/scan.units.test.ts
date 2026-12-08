import { describe, expect, it, vi } from 'vitest';
import type { Jwk } from '../auth/google-id-token';
import { AUDIENCE, OID, SCAN_ENV, TENANT, jwk as makeJwk, pair, signToken } from '../testing/entra';
import { loadConfig } from '../config';
import { LIMITS } from '../auth/rate-limit.guard';
import { STATUS_FOR_VERDICT, scanResultSchema } from './schemas';
import { ScanAuth, type ScanHttp } from './scan-auth';

const base = { DATABASE_URL: 'postgres://x', ALLOWED_ORIGINS: 'https://a.example' };
const scanEnv = SCAN_ENV;

describe('what a scan result says', () => {
  it('maps each verdict to a status, and a failed scan is never read as clean', () => {
    expect(STATUS_FOR_VERDICT).toEqual({ clean: 'clean', malicious: 'blocked', failed: 'scan_failed' });
  });

  it('accepts the three fields and nothing else', () => {
    expect(scanResultSchema.safeParse({ blobPath: 'org/1/abc', verdict: 'clean', eventId: 'e1' }).success).toBe(true);
  });

  it('error: refuses an unknown field, an unknown verdict, an empty or oversized path and a missing event id', () => {
    const good = { blobPath: 'org/1/abc', verdict: 'clean', eventId: 'e1' };
    for (const bad of [{ ...good, status: 'clean' }, { ...good, verdict: 'ready' }, { ...good, blobPath: '' }, { ...good, blobPath: 'x'.repeat(1025) }, { ...good, eventId: '' }, { blobPath: 'a', verdict: 'clean' }, 'text', null]) {
      expect(scanResultSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it('is limited per address, like the other routes that anyone can reach', () => {
    expect(LIMITS['attachments/scan-result']).toBeDefined();
  });
});

describe('the settings of the scan route', () => {
  it('has no scan settings unless all three are given', () => {
    expect(loadConfig(base).scan).toBeUndefined();
    expect(loadConfig({ ...base, SCAN_ENTRA_TENANT_ID: TENANT, SCAN_API_AUDIENCE: AUDIENCE }).scan).toBeUndefined();
    expect(loadConfig({ ...base, ...scanEnv }).scan).toEqual({ tenantId: TENANT, audience: AUDIENCE, principalId: OID });
  });

  it('error: refuses a tenant or identity that is not a GUID, because the tenant goes into a web address', () => {
    expect(() => loadConfig({ ...base, ...scanEnv, SCAN_ENTRA_TENANT_ID: '../evil' })).toThrow(/SCAN_ENTRA_TENANT_ID/);
    expect(() => loadConfig({ ...base, ...scanEnv, SCAN_FUNCTION_PRINCIPAL_ID: 'nope' })).toThrow(/SCAN_FUNCTION_PRINCIPAL_ID/);
  });
});

describe('ScanAuth', () => {
  const jwk = (kid: string): Jwk => makeJwk(pair.publicKey, kid);
  const bearer = (kid = 'k1', at?: number) => `Bearer ${signToken({}, { kid }, pair.privateKey, at === undefined ? undefined : Math.floor(at / 1000))}`;
  const http = (keys: Jwk[]) => vi.fn<ScanHttp>(async () => ({ ok: true, json: async () => ({ keys }) }));
  const auth = (fetcher: ScanHttp, on = true) => new ScanAuth(loadConfig(on ? { ...base, ...scanEnv } : base), fetcher);

  it('allows a good token, fetches the keys from the tenant address once, and keeps them', async () => {
    const fetcher = http([jwk('k1')]);
    const a = auth(fetcher);
    expect(a.configured).toBe(true);
    expect(await a.allows(bearer())).toBe(true);
    expect(await a.allows(bearer())).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe(`https://login.microsoftonline.com/${TENANT}/discovery/v2.0/keys`);
  });

  it('error: refuses a missing header, another scheme, and a token with an unknown key id, and fetches at most once more for the last', async () => {
    const fetcher = http([jwk('k1')]);
    const a = auth(fetcher);
    expect(await a.allows(undefined)).toBe(false);
    expect(await a.allows('Basic abc')).toBe(false);
    expect(await a.allows('Bearer not-a-token')).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
    expect(await a.allows(bearer('invented'))).toBe(false);
    expect(await a.allows(bearer('invented-too'))).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1); // the second unknown id does not make a second call inside the minute
  });

  it('picks up a rotated key by fetching again once the minute has passed', async () => {
    const fetcher = vi.fn<ScanHttp>().mockResolvedValueOnce({ ok: true, json: async () => ({ keys: [jwk('old')] }) }).mockResolvedValue({ ok: true, json: async () => ({ keys: [jwk('old'), jwk('k1')] }) });
    const a = auth(fetcher);
    const now = Date.now();
    expect(await a.allows(bearer(), now)).toBe(false);
    expect(await a.allows(bearer(), now + 61_000)).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('error: when Microsoft cannot be reached, or answers badly, nothing is allowed and nothing throws; the last good keys keep working', async () => {
    expect(await auth(vi.fn<ScanHttp>(async () => { throw new Error('timeout'); })).allows(bearer())).toBe(false);
    expect(await auth(vi.fn<ScanHttp>(async () => ({ ok: false, json: async () => ({}) }))).allows(bearer())).toBe(false);
    expect(await auth(vi.fn<ScanHttp>(async () => ({ ok: true, json: async () => null }))).allows(bearer())).toBe(false);
    const flaky = vi.fn<ScanHttp>().mockResolvedValueOnce({ ok: true, json: async () => ({ keys: [jwk('k1')] }) }).mockRejectedValue(new Error('down'));
    const a = auth(flaky);
    const now = Date.now();
    expect(await a.allows(bearer(), now)).toBe(true);
    expect(await a.allows(bearer('k1', now + 2 * 3_600_000), now + 2 * 3_600_000)).toBe(true);
  });

  it('error: is not configured without the settings, and allows nothing', async () => {
    const a = auth(http([jwk('k1')]), false);
    expect(a.configured).toBe(false);
    expect(await a.allows(bearer())).toBe(false);
  });
});
