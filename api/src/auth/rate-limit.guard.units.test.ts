import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { LIMITS, RateLimitGuard, WindowCounter } from './rate-limit.guard';

function ctx(path: string, ip: string, body: unknown = {}): { context: ExecutionContext; headers: Record<string, string> } {
  const headers: Record<string, string> = {};
  const http = { getRequest: () => ({ path, ip, body }), getResponse: () => ({ setHeader: (k: string, v: string) => { headers[k] = v; } }) };
  return { context: { switchToHttp: () => http } as unknown as ExecutionContext, headers };
}

describe('window counter', () => {
  it('lets calls through up to the limit', () => {
    const c = new WindowCounter(1000);
    expect([1, 2, 3].map(() => c.hit('k', 3, 0).ok)).toEqual([true, true, true]);
  });
  it('error: refuses the call over the limit and says when to retry', () => {
    const c = new WindowCounter(1000);
    c.hit('k', 1, 0);
    const over = c.hit('k', 1, 400);
    expect(over.ok).toBe(false);
    expect(over.retryAfterSeconds).toBe(1);
  });
  it('starts a new window after the old one ends', () => {
    const c = new WindowCounter(1000);
    c.hit('k', 1, 0);
    expect(c.hit('k', 1, 1000).ok).toBe(true);
  });
  it('edge case: clear forgets every count, so a refused key passes again', () => {
    const c = new WindowCounter();
    c.hit('k', 1, 0);
    expect(c.hit('k', 1, 10).ok).toBe(false);
    c.clear();
    expect(c.size).toBe(0);
    expect(c.hit('k', 1, 20).ok).toBe(true);
  });
  it('edge case: the map stays bounded when many distinct keys arrive in one window', () => {
    const c = new WindowCounter(1000, 5);
    for (let i = 0; i < 50; i++) c.hit(`k${i}`, 1, 0);
    expect(c.size).toBeLessThanOrEqual(5);
  });
  it('edge case: expired windows are dropped when the map is full', () => {
    const c = new WindowCounter(1000, 3);
    for (let i = 0; i < 3; i++) c.hit(`k${i}`, 1, 0);
    c.hit('new', 1, 5000);
    expect(c.size).toBe(1);
  });
});

describe('rate limit guard', () => {
  const limit = LIMITS['auth/login'].perAddress;
  it('passes calls under the limit and routes it does not list', () => {
    const g = new RateLimitGuard();
    expect(g.canActivate(ctx('/api/auth/login', '1.1.1.1').context, 0)).toBe(true);
    for (let i = 0; i < 100; i++) expect(g.canActivate(ctx('/api/me', '1.1.1.1').context, 0)).toBe(true);
  });
  it('error: answers 429 with Retry-After and no stack once an address is over the limit', () => {
    const g = new RateLimitGuard();
    for (let i = 0; i < limit; i++) g.canActivate(ctx('/api/auth/login', '2.2.2.2').context, 0);
    const over = ctx('/api/auth/login', '2.2.2.2');
    let caught: { getStatus(): number; getResponse(): unknown } | undefined;
    try { g.canActivate(over.context, 1000); } catch (e) { caught = e as typeof caught; }
    expect(caught?.getStatus()).toBe(429);
    expect(JSON.stringify(caught?.getResponse())).toContain('rate_limited');
    expect(over.headers['Retry-After']).toBe('59');
  });
  it('keeps other addresses and other routes independent', () => {
    const g = new RateLimitGuard();
    for (let i = 0; i < limit; i++) g.canActivate(ctx('/api/auth/login', '3.3.3.3').context, 0);
    expect(g.canActivate(ctx('/api/auth/login', '4.4.4.4').context, 0)).toBe(true);
    expect(g.canActivate(ctx('/api/auth/login/two-step', '3.3.3.3').context, 0)).toBe(true);
  });
  it('error: limits one account across many addresses', () => {
    const g = new RateLimitGuard();
    const perEmail = LIMITS['auth/signup'].perEmail ?? 0;
    for (let i = 0; i < perEmail; i++) g.canActivate(ctx('/api/auth/signup', `5.5.5.${i}`, { email: 'A@x.example' }).context, 0);
    expect(() => g.canActivate(ctx('/api/auth/signup', '5.5.6.1', { email: 'a@X.example ' }).context, 0)).toThrow();
  });
  it('edge case: a missing or non-text email is counted by address only', () => {
    const g = new RateLimitGuard();
    expect(g.canActivate(ctx('/api/auth/signup', '6.6.6.6', { email: 42 }).context, 0)).toBe(true);
    expect(g.canActivate(ctx('/api/auth/signup', '6.6.6.6', undefined).context, 0)).toBe(true);
  });
  it('resets in a new window', () => {
    const g = new RateLimitGuard();
    for (let i = 0; i < limit; i++) g.canActivate(ctx('/api/auth/login', '7.7.7.7').context, 0);
    expect(g.canActivate(ctx('/api/auth/login', '7.7.7.7').context, 60_000)).toBe(true);
  });
});
