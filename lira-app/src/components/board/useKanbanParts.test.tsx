import { act, type RefObject } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup } from '../../test/render';
import { hookResult } from './hookProbe';
import { appStorage } from '../../utils/appStorage';
import { useBoardContentHeight, useWipLimits } from './useKanbanParts';

beforeEach(() => vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => { cleanup(); appStorage.remove('lira_wip_limits'); vi.unstubAllGlobals(); });

describe('useWipLimits', () => {
  it('reads the saved limits and again when they change', () => {
    appStorage.set('lira_wip_limits', '{"todo":2}');
    const result = hookResult(useWipLimits);
    expect(result.current).toEqual({ todo: 2 });
    act(() => { appStorage.set('lira_wip_limits', '{"todo":6}'); window.dispatchEvent(new Event('lira_wip_limits_changed')); });
    expect(result.current).toEqual({ todo: 6 });
  });
});

describe('useBoardContentHeight', () => {
  it('is at least 700, and grows with the board\'s scroll height', () => {
    const el = { scrollHeight: 1200, clientHeight: 500 } as HTMLDivElement;
    const ref = { current: el } as RefObject<HTMLDivElement>;
    const result = hookResult(() => useBoardContentHeight(ref, [], []));
    expect(result.current).toBe(1160);
    (el as { scrollHeight: number }).scrollHeight = 300;
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(result.current).toBe(700);
  });
});
