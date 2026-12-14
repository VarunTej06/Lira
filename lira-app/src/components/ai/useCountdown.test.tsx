import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, mount } from '../../test/render';
import { timeLeftText, useCountdown } from './useCountdown';

const held: { ms: number } = { ms: -1 };
const keep = (ms: number) => { held.ms = ms; };
function Probe({ until }: { until: string }) { keep(useCountdown(until)); return null; }

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] }); vi.setSystemTime(Date.parse('2026-12-12T10:00:00.000Z')); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('useCountdown', () => {
  it('counts down to the time and stops at zero', () => {
    mount(<Probe until="2026-12-12T10:00:12.000Z" />);
    expect(held.ms).toBe(12000);
    act(() => { vi.advanceTimersByTime(10000); });
    expect(held.ms).toBe(2000);
    act(() => { vi.advanceTimersByTime(20000); });
    expect(held.ms).toBe(0);
  });

  it('is zero for a time already past or one that is not a date', () => {
    mount(<Probe until="2026-12-12T09:00:00.000Z" />);
    expect(held.ms).toBe(0);
    cleanup();
    mount(<Probe until="soon" />);
    expect(held.ms).toBe(0);
  });
});

describe('timeLeftText', () => {
  it('rounds to minutes or hours', () => {
    expect(timeLeftText(20000)).toBe('less than a minute');
    expect(timeLeftText(0)).toBe('less than a minute');
    expect(timeLeftText(9 * 60000 + 1)).toBe('10 minutes');
    expect(timeLeftText(60 * 60000)).toBe('1 hour');
    expect(timeLeftText(24 * 3600000)).toBe('24 hours');
  });
});
