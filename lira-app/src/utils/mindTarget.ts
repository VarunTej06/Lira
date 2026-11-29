/** The id of an idea's element, so the board (a tree) can point at the selected one with aria-activedescendant. */
export const ideaElementId = (id: string) => `mind-idea-${id}`;

/** What a double click on the storyboard landed on: the bend handle of a line, an idea or a shape, or nothing it acts on. */
export type BoardTarget = { kind: 'bend'; linkId: string } | { kind: 'item'; id: string } | null;

/**
 * The board listens once, on the drawing, instead of on every idea and shape; this finds what was hit from the data attributes
 * each one carries. A line's handles are drawn over the shapes, so they are looked at first.
 */
export function boardTarget(el: Element | null): BoardTarget {
  const handle = el?.closest('[data-link-handle]');
  if (handle) {
    const linkId = handle.getAttribute('data-link-of');
    return handle.getAttribute('data-link-handle') === 'bend' && linkId ? { kind: 'bend', linkId } : null;
  }
  const item = el?.closest('[data-node-id], [data-shape-id]');
  const id = item?.getAttribute('data-node-id') ?? item?.getAttribute('data-shape-id');
  return id ? { kind: 'item', id } : null;
}
