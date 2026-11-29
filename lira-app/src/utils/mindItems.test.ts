import { describe, expect, it } from 'vitest';
import { itemsOf } from './mindItems';

const box = { x: 0, y: 0, w: 10, h: 10 };

describe('itemsOf', () => {
  it('lists the ideas and then the shapes, marking ellipses', () => {
    const all = itemsOf(new Map([['a', box]]), [{ id: 's1', x: 1, y: 2, w: 3, h: 4, kind: 'ellipse' }, { id: 's2', x: 5, y: 6, w: 7, h: 8, kind: 'box' }]);
    expect([...all.keys()]).toEqual(['a', 's1', 's2']);
    expect(all.get('s1')).toEqual({ x: 1, y: 2, w: 3, h: 4, ellipse: true });
    expect(all.get('s2')?.ellipse).toBe(false);
  });

  it('lets a shape replace an idea with the same id and leaves the ideas alone', () => {
    const ideas = new Map([['a', box]]);
    const all = itemsOf(ideas, [{ id: 'a', x: 9, y: 9, w: 1, h: 1, kind: 'note' }]);
    expect(all.get('a')?.x).toBe(9);
    expect(ideas.get('a')?.x).toBe(0);
  });
});
