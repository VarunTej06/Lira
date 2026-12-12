import { createHash, randomBytes } from 'node:crypto';

/**
 * The browser keeps the session under this name. `__Host-` makes the browser refuse the cookie unless it is Secure, set from this
 * host with Path=/ and no Domain, so a sibling sub-domain cannot plant or overwrite it. It needs Secure, so plain-http local runs
 * (COOKIE_SECURE=false) use the plain name.
 */
export const cookieName = (secure: boolean): string => (secure ? '__Host-lira_session' : 'lira_session');

/** 32 random bytes, written in 43 URL-safe characters. */
export const newToken = (): string => randomBytes(32).toString('base64url');

/** Only this hash is stored: a copy of the database cannot be used to sign in. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

export interface CookieFlags { httpOnly: boolean; secure: boolean; sameSite: 'Lax' | 'Strict'; path: string }

/** The one place a Set-Cookie string is built, so the session and the sign-in cookies cannot drift apart. */
export function cookieHeader(name: string, value: string, maxAgeSeconds: number, flags: CookieFlags): string {
  return `${name}=${value}; Max-Age=${maxAgeSeconds}; Path=${flags.path}${flags.httpOnly ? '; HttpOnly' : ''}; SameSite=${flags.sameSite}${flags.secure ? '; Secure' : ''}`;
}

const sessionFlags = (secure: boolean): CookieFlags => ({ httpOnly: true, secure, sameSite: 'Lax', path: '/' });

export const sessionCookie = (token: string, maxAgeSeconds: number, secure: boolean): string => cookieHeader(cookieName(secure), token, maxAgeSeconds, sessionFlags(secure));

export const clearedCookie = (secure: boolean): string => cookieHeader(cookieName(secure), '', 0, sessionFlags(secure));

/** The session token from a Cookie header, or undefined when it is missing or not shaped like one of ours. `name` comes from `cookieName`. */
export function tokenFromCookieHeader(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const at = part.indexOf('=');
    if (at < 0 || part.slice(0, at).trim() !== name) continue;
    const value = part.slice(at + 1).trim();
    return TOKEN_SHAPE.test(value) ? value : undefined;
  }
  return undefined;
}

export function sessionSeconds(remember: boolean, sessionHours: number, rememberDays: number): number {
  return remember ? rememberDays * 86400 : sessionHours * 3600;
}
