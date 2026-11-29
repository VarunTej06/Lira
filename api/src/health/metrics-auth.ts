import { createHash, timingSafeEqual } from 'node:crypto';

/** True when the Authorization header carries exactly `Bearer <token>`. Compared in constant time, so the answer time gives nothing away. */
export function bearerMatches(header: string | undefined, token: string): boolean {
  const given = /^Bearer (.+)$/.exec(header ?? '')?.[1];
  if (!given) return false;
  const digest = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(digest(given), digest(token));
}
