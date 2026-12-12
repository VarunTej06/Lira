import type { NextFunction, Request, Response } from 'express';

/** Fixed for every API answer. The API only sends JSON, so nothing may load, frame or be embedded from it. */
const HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-site',
};

export const HSTS = 'max-age=31536000; includeSubDomains';

/**
 * HSTS goes out only on a request that arrived over HTTPS (`req.secure`, which follows X-Forwarded-Proto through the
 * trusted proxy hops), so a plain-http local run is never told to pin itself to HTTPS. Browsers ignore the header on http anyway.
 */
export function securityHeaders(req: Pick<Request, 'secure'>, res: Pick<Response, 'setHeader'>, next: NextFunction): void {
  for (const [name, value] of Object.entries(HEADERS)) res.setHeader(name, value);
  if (req.secure) res.setHeader('Strict-Transport-Security', HSTS);
  next();
}
