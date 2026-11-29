import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, mount, q, settle } from '../../../test/render';
import { canHoverDevice, fuzzyMatch, relativeTime, useHoverMenu } from './shared';

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('relativeTime', () => {
  it('says "recently" when there is no date', () => {
    expect(relativeTime(undefined)).toBe('recently');
  });
  it('counts minutes, hours and days back from now', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-10T12:00:00Z'));
    expect(relativeTime(new Date('2026-06-10T11:59:40Z'))).toBe('just now');
    expect(relativeTime(new Date('2026-06-10T11:30:00Z'))).toBe('30m ago');
    expect(relativeTime('2026-06-10T09:00:00Z')).toBe('3h ago');
    expect(relativeTime('2026-06-07T12:00:00Z')).toBe('3d ago');
  });
});

describe('fuzzyMatch', () => {
  it('matches letters in order, ignoring case', () => {
    expect(fuzzyMatch('bgf', 'Big Fix')).toBe(true);
  });
  it('rejects letters out of order or missing', () => {
    expect(fuzzyMatch('xb', 'Big Fix')).toBe(false);
    expect(fuzzyMatch('zzz', 'Big Fix')).toBe(false);
  });
  it('matches an empty query', () => {
    expect(fuzzyMatch('', 'anything')).toBe(true);
  });
});

const stubHover = (hover: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: hover && query === '(hover: hover)' }));

describe('canHoverDevice', () => {
  it('is true for a mouse and false for touch', () => {
    stubHover(true);
    expect(canHoverDevice()).toBe(true);
    stubHover(false);
    expect(canHoverDevice()).toBe(false);
  });
});

function Hover({ set }: { set: (v: boolean) => void }) {
  const h = useHoverMenu(set);
  return <button type="button" data-testid="h" onMouseEnter={h.onMouseEnter} onMouseLeave={h.onMouseLeave} />;
}
const fire = (type: string) => q('[data-testid="h"]')?.dispatchEvent(new MouseEvent(type, { bubbles: true }));

describe('useHoverMenu', () => {
  it('opens shortly after the pointer enters and closes after it leaves', async () => {
    stubHover(true);
    const set = vi.fn();
    mount(<Hover set={set} />);
    fire('mouseover');
    await settle(150);
    expect(set).toHaveBeenLastCalledWith(true);
    fire('mouseout');
    await settle(320);
    expect(set).toHaveBeenLastCalledWith(false);
  });
  it('does nothing on a touch device', async () => {
    stubHover(false);
    const set = vi.fn();
    mount(<Hover set={set} />);
    fire('mouseover');
    fire('mouseout');
    await settle(320);
    expect(set).not.toHaveBeenCalled();
  });
  it('cancels the open when the pointer leaves quickly', async () => {
    stubHover(true);
    const set = vi.fn();
    mount(<Hover set={set} />);
    fire('mouseover');
    fire('mouseout');
    await settle(150);
    expect(set).not.toHaveBeenCalledWith(true);
  });
});
