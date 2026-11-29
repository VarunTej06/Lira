import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, mount, q } from '../../test/render';
import { ProgressRing } from './ProgressRing';

afterEach(cleanup);
const ring = (percent: number) => mount(<ProgressRing percent={percent} label={`${percent}% done`} discClass="bg-a" trackClass="stroke-b" arcClass="stroke-c" />);

describe('ProgressRing', () => {
  it('shows the whole percent in the centre of the ring', () => {
    ring(88);
    expect(q('[role="img"]')?.textContent).toBe('88%');
  });

  it('is read as one picture with its label; the drawing and the centre text are hidden from screen readers', () => {
    ring(88);
    expect(q('[role="img"]')?.getAttribute('aria-label')).toBe('88% done');
    expect(q('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(q('[role="img"] span')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws a track and an arc in the colours it was given', () => {
    ring(40);
    expect(q('circle.stroke-b')).not.toBeNull();
    expect(q('circle.stroke-c')).not.toBeNull();
    expect(q('[role="img"]')?.className).toContain('bg-a');
  });

  it('shows three digits at 100% in a ring big enough to keep them off the arc', () => {
    ring(100);
    expect(q('[role="img"]')?.textContent).toBe('100%');
    expect(q('[role="img"]')?.className).toContain('w-16 h-16');
    expect(q('[role="img"] span')?.className).toContain('text-sm');
  });

  it('edge case: rounds a fraction, and clamps a value below 0 or above 100', () => {
    ring(33.6);
    expect(q('[role="img"]')?.textContent).toBe('34%');
    cleanup();
    ring(250);
    expect(q('[role="img"]')?.textContent).toBe('100%');
    cleanup();
    ring(-5);
    expect(q('[role="img"]')?.textContent).toBe('0%');
  });
});
