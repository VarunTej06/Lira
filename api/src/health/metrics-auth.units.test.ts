import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config';
import { bearerMatches } from './metrics-auth';

const TOKEN = 'a'.repeat(32);

describe('reading /metrics needs the token', () => {
  it('accepts exactly "Bearer <token>"', () => {
    expect(bearerMatches(`Bearer ${TOKEN}`, TOKEN)).toBe(true);
  });

  it('refuses no header, another scheme, a wrong or partial token', () => {
    for (const header of [undefined, '', TOKEN, `Basic ${TOKEN}`, `Bearer ${TOKEN}x`, `Bearer ${TOKEN.slice(1)}`, 'Bearer ', `bearer ${TOKEN}`]) {
      expect(bearerMatches(header, TOKEN), String(header)).toBe(false);
    }
  });

  it('is off unless METRICS_TOKEN is set, and a short token is refused at start', () => {
    const base = { DATABASE_URL: 'postgres://x', ALLOWED_ORIGINS: 'https://a.example' };
    expect(loadConfig(base).metricsToken).toBeUndefined();
    expect(loadConfig({ ...base, METRICS_TOKEN: TOKEN }).metricsToken).toBe(TOKEN);
    expect(() => loadConfig({ ...base, METRICS_TOKEN: 'short' })).toThrow(/METRICS_TOKEN/);
  });
});
