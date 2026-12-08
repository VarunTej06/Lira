import { describe, expect, it } from 'vitest';
import { OID, TENANT, jwk, other, pair, signToken } from '../testing/entra';
import { keyIdOf, verifyEntraToken, type EntraChecks } from './entra-token';

const NOW = 1_800_000_000_000;
const SECONDS = NOW / 1000;
const checks: EntraChecks = { tenant: TENANT, audience: 'api://lira-test', principalId: OID, keys: [jwk(pair.publicKey, 'k1')], now: NOW };
const token = (claims: object = {}, header: object = {}, key = pair.privateKey) => signToken(claims, header, key, SECONDS);
const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('checking the access token of the scan function', () => {
  it('accepts a token that passes every check, with either of Entra issuers and an audience list', () => {
    expect(verifyEntraToken(token(), checks)).toBe(true);
    expect(verifyEntraToken(token({ iss: `https://sts.windows.net/${TENANT}/` }), checks)).toBe(true);
    expect(verifyEntraToken(token({ aud: ['x', 'api://lira-test'] }), checks)).toBe(true);
    expect(verifyEntraToken(token({ oid: OID.toUpperCase() }), checks)).toBe(true);
  });

  it('error: refuses a key id Entra did not publish, and a signature made with another key', () => {
    expect(verifyEntraToken(token({}, { kid: 'k9' }), checks)).toBe(false);
    expect(verifyEntraToken(token({}, {}, other.privateKey), checks)).toBe(false);
  });

  it('error: refuses another algorithm, and a token with no signature', () => {
    expect(verifyEntraToken(token({}, { alg: 'HS256' }), checks)).toBe(false);
    expect(verifyEntraToken(token({}, { alg: 'none' }), checks)).toBe(false);
    expect(verifyEntraToken(`${token().split('.').slice(0, 2).join('.')}.`, checks)).toBe(false);
  });

  it('error: refuses the wrong issuer, tenant, audience and calling identity', () => {
    expect(verifyEntraToken(token({ iss: 'https://login.microsoftonline.com/other-tenant/v2.0' }), checks)).toBe(false);
    expect(verifyEntraToken(token({ iss: `https://evil.example/${TENANT}/v2.0` }), checks)).toBe(false);
    expect(verifyEntraToken(token({ aud: 'api://someone-else' }), checks)).toBe(false);
    expect(verifyEntraToken(token({ oid: 'ffffffff-bbbb-cccc-dddd-eeeeeeeeeeee' }), checks)).toBe(false);
    expect(verifyEntraToken(token({ oid: undefined }), checks)).toBe(false);
  });

  it('error: refuses an expired token, one not yet valid beyond the skew, and one without an expiry', () => {
    expect(verifyEntraToken(token({ exp: SECONDS - 1 }), checks)).toBe(false);
    expect(verifyEntraToken(token({ exp: undefined }), checks)).toBe(false);
    expect(verifyEntraToken(token({ nbf: SECONDS + 600 }), checks)).toBe(false);
    expect(verifyEntraToken(token({ nbf: SECONDS + 30 }), checks)).toBe(true); // inside the 60 second skew
  });

  it('error: refuses what is not a token, without throwing', () => {
    for (const bad of ['', 'abc', 'a.b', 'a.b.c', '...', `${b64({ alg: 'RS256', kid: 'k1' })}.not-json.sig`]) expect(verifyEntraToken(bad, checks), bad).toBe(false);
    expect(verifyEntraToken(token(), { ...checks, keys: [] })).toBe(false);
  });

  it('reads the key id from a header, and gives null for anything unreadable', () => {
    expect(keyIdOf(token())).toBe('k1');
    expect(keyIdOf('')).toBeNull();
    expect(keyIdOf('%%%.x.y')).toBeNull();
    expect(keyIdOf(`${b64({ alg: 'RS256', kid: 7 })}.x.y`)).toBeNull();
  });
});
