import type { Item } from './mindFree';

/** Where every idea and shape is, by id, for lines and comments to attach to: the ideas as laid out, then the shapes over them. */
export function itemsOf(
  boxes: ReadonlyMap<string, Item>,
  shapes: readonly { id: string; x: number; y: number; w: number; h: number; kind: string }[],
): Map<string, Item> {
  const all = new Map<string, Item>(boxes);
  for (const s of shapes) all.set(s.id, { x: s.x, y: s.y, w: s.w, h: s.h, ellipse: s.kind === 'ellipse' });
  return all;
}
