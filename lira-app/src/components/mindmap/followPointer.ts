import type { PointerEvent } from 'react';

type PointerMove = globalThis.PointerEvent;
export type Step = (dx: number, dy: number, m: PointerMove) => void;

/**
 * Follows the pointer after a press until it is let go, handing each step to `step` (in drawing units, so `scale` is the zoom) and the
 * last one to `done`. A press that does not move 4 pixels is no drag: `done` is not called. `onEnd` runs when the pointer is let go.
 */
export function followPointer(e: PointerEvent, scale: number, step: Step, done: Step, onEnd: () => void) {
  e.stopPropagation();
  const origin = { x: e.clientX, y: e.clientY };
  let moved = false;
  const delta = (m: PointerMove) => [Math.round((m.clientX - origin.x) / scale), Math.round((m.clientY - origin.y) / scale)] as const;
  const move = (m: PointerMove) => {
    if (!moved && Math.hypot(m.clientX - origin.x, m.clientY - origin.y) < 4) return;
    moved = true; step(...delta(m), m);
  };
  const up = (m: PointerMove) => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
    onEnd();
    if (moved) done(...delta(m), m);
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
}
