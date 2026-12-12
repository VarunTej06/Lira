import { describe, expect, it } from 'vitest';
import { lastActive } from './lastActive';

const NOW = Date.parse('2026-12-12T12:00:00Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe('lastActive', () => {
  it('says now, minutes, hours and days as the session gets older', () => {
    expect(lastActive(ago(10_000), NOW)).toBe('Active now');
    expect(lastActive(ago(5 * 60_000), NOW)).toBe('Active 5 min ago');
    expect(lastActive(ago(3 * 3_600_000), NOW)).toBe('Active 3 h ago');
    expect(lastActive(ago(2 * 86_400_000), NOW)).toBe('Active 2 d ago');
  });

  it('gives a date after a week', () => {
    expect(lastActive('2026-11-01T10:00:00Z', NOW)).toBe('Last active 1 Nov 2026');
  });

  it('survives a bad date and a time in the future', () => {
    expect(lastActive('not a date', NOW)).toBe('Last active unknown');
    expect(lastActive(ago(-60_000), NOW)).toBe('Active now');
  });
});
