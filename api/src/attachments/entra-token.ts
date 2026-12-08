import { createPublicKey, verify } from 'node:crypto';
import type { Jwk } from '../auth/google-id-token';

export interface EntraChecks {
  tenant: string;
  /** The audience the token must have been asked for: this API. */
  audience: string;
  /** The object id of the one identity allowed to call: the scan function's managed identity. */
  principalId: string;
  keys: Jwk[];
  now?: number;
}

/** How early a token's "not before" may be ahead of this server's clock. */
const SKEW_SECONDS = 60;

const decode = (part: string): Record<string, unknown> => JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;

/** The key id a token names in its header, or null when it cannot be read. Only used to pick a key: nothing is trusted until the signature is checked. */
export function keyIdOf(token: string): string | null {
  try {
    const kid = decode(token.split('.')[0] ?? '').kid;
    return typeof kid === 'string' ? kid : null;
  } catch {
    return null;
  }
}

/**
 * Whether this Microsoft Entra access token proves the caller is the scan function: the signature (RS256, with one of Entra's published
 * keys), the issuer for our tenant, the audience, the times, and the object id of the calling identity. Every check must pass.
 */
export function verifyEntraToken(token: string, checks: EntraChecks): boolean {
  try {
    const [head, body, signature] = token.split('.');
    if (!head || !body || !signature) return false;
    const header = decode(head);
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') return false;
    const jwk = checks.keys.find(k => k.kid === header.kid);
    if (!jwk) return false;
    if (!verify('RSA-SHA256', Buffer.from(`${head}.${body}`), createPublicKey({ key: jwk as never, format: 'jwk' }), Buffer.from(signature, 'base64url'))) return false;
    const claims = decode(body);
    const now = Math.floor((checks.now ?? Date.now()) / 1000);
    const issuers = [`https://login.microsoftonline.com/${checks.tenant}/v2.0`, `https://sts.windows.net/${checks.tenant}/`];
    if (typeof claims.iss !== 'string' || !issuers.includes(claims.iss)) return false;
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!audience.includes(checks.audience)) return false;
    if (typeof claims.exp !== 'number' || claims.exp <= now) return false;
    if (claims.nbf !== undefined && (typeof claims.nbf !== 'number' || claims.nbf > now + SKEW_SECONDS)) return false;
    return typeof claims.oid === 'string' && claims.oid.toLowerCase() === checks.principalId.toLowerCase();
  } catch {
    return false;
  }
}
