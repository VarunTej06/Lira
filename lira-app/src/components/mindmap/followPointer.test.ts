import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PointerEvent } from 'react';
import { followPointer } from './followPointer';

const press = (x: number, y: number) => ({ clientX: x, clientY: y, stopPropagation: vi.fn() }) as unknown as PointerEvent & { stopPropagation: () => void };
const fire = (type: string, x: number, y: number) => window.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y }));

afterEach(() => { fire('pointerup', 0, 0); });

describe('followPointer', () => {
  it('hands each step and the last one in drawing units (pixels over the zoom, rounded)', () => {
    const step = vi.fn(); const done = vi.fn(); const end = vi.fn();
    followPointer(press(10, 10), 2, step, done, end);
    fire('pointermove', 31, 10);
    expect(step).toHaveBeenLastCalledWith(11, 0, expect.anything());
    fire('pointerup', 50, 30);
    expect(done).toHaveBeenCalledWith(20, 10, expect.anything());
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('is no drag when the pointer moves under 4 pixels, but still reports the end', () => {
    const step = vi.fn(); const done = vi.fn(); const end = vi.fn();
    followPointer(press(0, 0), 1, step, done, end);
    fire('pointermove', 3, 0);
    fire('pointerup', 3, 0);
    expect(step).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('stops the press reaching the elements behind and stops listening after the pointer is let go', () => {
    const e = press(0, 0); const step = vi.fn();
    followPointer(e, 1, step, vi.fn(), vi.fn());
    expect(e.stopPropagation).toHaveBeenCalled();
    fire('pointerup', 0, 0);
    fire('pointermove', 50, 50);
    expect(step).not.toHaveBeenCalled();
  });
});
