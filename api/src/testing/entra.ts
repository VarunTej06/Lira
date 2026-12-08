import { createSign, generateKeyPairSync, type KeyObject } from 'node:crypto';
import type { Jwk } from '../auth/google-id-token';

/** Made-up Entra settings and a test signing key, so tests can sign access tokens the way Entra would without reaching Microsoft. */
export const TENANT = '11111111-2222-3333-4444-555555555555';
export const OID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
export const AUDIENCE = 'api://lira-test';
export const SCAN_ENV = { SCAN_ENTRA_TENANT_ID: TENANT, SCAN_API_AUDIENCE: AUDIENCE, SCAN_FUNCTION_PRINCIPAL_ID: OID };

export const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
/** A second key Entra never published: a token signed with it is forged. */
export const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
export const jwk = (key: KeyObject, kid: string): Jwk => ({ ...(key.export({ format: 'jwk' }) as Jwk), kid });

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Claims that pass every check at `nowSeconds`. */
export const goodClaims = (nowSeconds = Math.floor(Date.now() / 1000)) => ({ iss: `https://login.microsoftonline.com/${TENANT}/v2.0`, aud: AUDIENCE, exp: nowSeconds + 600, nbf: nowSeconds - 5, oid: OID });

/** A signed token; `claims` and `header` change one thing at a time, and `now` makes the good claims for another moment. */
export function signToken(claims: object = {}, header: object = {}, key: KeyObject = pair.privateKey, now?: number): string {
  const head = b64({ alg: 'RS256', kid: 'k1', typ: 'JWT', ...header });
  const body = b64({ ...goodClaims(now), ...claims });
  return `${head}.${body}.${createSign('RSA-SHA256').update(`${head}.${body}`).sign(key).toString('base64url')}`;
}

/** What Entra's key address would answer: the public half of the test key. */
export const keysResponse = { ok: true, json: async () => ({ keys: [jwk(pair.publicKey, 'k1')] }) };
