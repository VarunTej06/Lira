import { bendFor, FREE, resizeFrom, type Handle, type Item, type Link, type Pt, type Shape } from './mindFree';

/** A shape being moved or resized by the pointer: how far it has gone, and by which handle (none when it is moved whole). */
export type ShapeDrag = { kind: 'shape'; id: string; handle: Handle | null; dx: number; dy: number };
/** A line being bent, or having one end moved, with the pointer where it is now. */
export type LinkDrag = { kind: 'link'; id: string; part: 'from' | 'to' | 'bend'; at: Pt };

/** The shapes as they look right now, with the one being dragged or resized where the pointer has taken it. */
export function liveShapes(shapes: readonly Shape[], drag: ShapeDrag | LinkDrag | null): Shape[] {
  return shapes.map(s => {
    if (drag?.kind !== 'shape' || drag.id !== s.id) return s;
    return drag.handle ? { ...s, ...resizeFrom(s, drag.handle, drag.dx, drag.dy) } : { ...s, x: s.x + drag.dx, y: s.y + drag.dy };
  });
}

/** The lines as they look right now: the one being bent or having an end moved follows the pointer. */
export function liveLinks(links: readonly Link[], drag: ShapeDrag | LinkDrag | null, items: ReadonlyMap<string, Item>): Link[] {
  return links.map(l => {
    if (drag?.kind !== 'link' || drag.id !== l.id) return l;
    if (drag.part === 'bend') return { ...l, bend: bendFor(l, items, drag.at) };
    return drag.part === 'from' ? { ...l, from: FREE, fromAt: drag.at } : { ...l, to: FREE, toAt: drag.at };
  });
}
