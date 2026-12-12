import { type CanActivate, type ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';

const WINDOW_MS = 60_000;
/** The map is cleaned when it grows past this, so a flood of distinct addresses cannot use up memory. */
const MAX_ENTRIES = 10_000;

/** Calls allowed per minute for one route, counted per network address and, where the body names an account, per email. */
export interface Limit { perAddress: number; perEmail?: number }

/** The routes that cost something or guess something. Any other route is not limited by this guard. */
export const LIMITS: Readonly<Record<string, Limit>> = {
  'auth/signup': { perAddress: 10, perEmail: 5 },
  'auth/login': { perAddress: 20, perEmail: 10 },
  'auth/login/two-step': { perAddress: 20 },
  'auth/forgot-password': { perAddress: 10, perEmail: 5 },
  'auth/reset-password': { perAddress: 10 },
  'auth/verify-email': { perAddress: 20 },
  // A signed-in person proving it is them; the wrong-proof lock per account is in the database (account.service.ts).
  'me/password': { perAddress: 20 },
  'me/reauth': { perAddress: 20 },
  'auth/google/start': { perAddress: 30 },
  'auth/google/callback': { perAddress: 30 },
  // The scan function reports one file at a time; this only stops a flood of forged calls (each is refused before it costs a query).
  'attachments/scan-result': { perAddress: 600 },
};

/** A fixed-window counter. `hit` says whether the key is still inside its allowance for the current window. */
export class WindowCounter {
  private readonly windows = new Map<string, { start: number; count: number }>();
  private readonly windowMs: number;
  private readonly maxEntries: number;

  constructor(windowMs = WINDOW_MS, maxEntries = MAX_ENTRIES) {
    this.windowMs = windowMs;
    this.maxEntries = maxEntries;
  }

  get size(): number { return this.windows.size; }

  clear(): void { this.windows.clear(); }

  hit(key: string, limit: number, now: number): { ok: boolean; retryAfterSeconds: number } {
    if (this.windows.size >= this.maxEntries) this.sweep(now);
    let w = this.windows.get(key);
    if (!w || now - w.start >= this.windowMs) { w = { start: now, count: 0 }; this.windows.set(key, w); }
    w.count += 1;
    return { ok: w.count <= limit, retryAfterSeconds: Math.max(1, Math.ceil((w.start + this.windowMs - now) / 1000)) };
  }

  private sweep(now: number): void {
    for (const [key, w] of this.windows) if (now - w.start >= this.windowMs) this.windows.delete(key);
    // Still full of live windows: drop the oldest, so one flood cannot grow the map without bound.
    for (const key of this.windows.keys()) { if (this.windows.size < this.maxEntries) break; this.windows.delete(key); }
  }
}

/**
 * A quick brake on one address or account hammering the sign-in routes. The counters live in this process only, so each API
 * instance limits separately; the lockout in the database (login_attempts) still covers wrong passwords for an account across instances.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly counter = new WindowCounter();

  /** Forgets every count. The database tests sign up many people from one address and call this, as they clear login_attempts. */
  clear(): void { this.counter.clear(); }

  canActivate(context: ExecutionContext, now = Date.now()): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const route = Object.keys(LIMITS).find(r => req.path.endsWith(`/${r}`));
    if (!route) return true;
    const limit = LIMITS[route];
    const email = (req.body as { email?: unknown } | undefined)?.email;
    const checks = [this.counter.hit(`${route}|ip|${req.ip ?? 'unknown'}`, limit.perAddress, now)];
    if (limit.perEmail && typeof email === 'string' && email) checks.push(this.counter.hit(`${route}|email|${email.trim().toLowerCase().slice(0, 254)}`, limit.perEmail, now));
    const refused = checks.find(c => !c.ok);
    if (!refused) return true;
    http.getResponse<Response>().setHeader('Retry-After', String(refused.retryAfterSeconds));
    throw new HttpException({ code: 'rate_limited', message: 'Too many attempts. Wait a moment and try again.' }, HttpStatus.TOO_MANY_REQUESTS);
  }
}
