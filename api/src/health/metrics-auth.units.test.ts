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

describe('edge cases of the token check', () => {
  it('refuses a token of another length without throwing, and one with trailing blanks or no token at all', () => {
    expect(() => bearerMatches('Bearer x', TOKEN)).not.toThrow();
    expect(bearerMatches('Bearer x', TOKEN)).toBe(false);
    expect(bearerMatches(`Bearer ${TOKEN} `, TOKEN)).toBe(false);
    expect(bearerMatches('Bearer', TOKEN)).toBe(false);
  });

  it('refuses a token that is only a prefix of the real one, and one with a second header hidden after a newline', () => {
    expect(bearerMatches(`Bearer ${TOKEN.slice(0, 16)}`, TOKEN)).toBe(false);
    expect(bearerMatches(`Bearer ${TOKEN}\nBearer ${TOKEN}`, TOKEN)).toBe(false);
  });

  it('refuses a METRICS_TOKEN one character short of 32 at start, and accepts exactly 32', () => {
    const base = { DATABASE_URL: 'postgres://x', ALLOWED_ORIGINS: 'https://a.example' };
    expect(() => loadConfig({ ...base, METRICS_TOKEN: 'a'.repeat(31) })).toThrow(/METRICS_TOKEN/);
    expect(loadConfig({ ...base, METRICS_TOKEN: 'a'.repeat(32) }).metricsToken).toHaveLength(32);
  });
});
