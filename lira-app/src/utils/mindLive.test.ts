import { describe, expect, it } from 'vitest';
import { liveLinks, liveShapes } from './mindLive';
import { FREE, newShape, type Link } from './mindFree';

const a = newShape('box', 'a', 10, 20);
const b = newShape('box', 'b', 100, 100);
const line: Link = { id: 'l', from: 'a', to: 'b', arrow: false };

describe('liveShapes', () => {
  it('moves only the shape being dragged, by the distance so far', () => {
    const [moved, other] = liveShapes([a, b], { kind: 'shape', id: 'a', handle: null, dx: 5, dy: -3 });
    expect(moved).toMatchObject({ x: a.x + 5, y: a.y - 3 });
    expect(other).toBe(b);
  });

  it('resizes from a handle instead of moving', () => {
    const [resized] = liveShapes([a], { kind: 'shape', id: 'a', handle: { x: 1, y: 1 }, dx: 30, dy: 10 });
    expect(resized.x).toBe(a.x);
    expect(resized.w).toBe(a.w + 30);
  });

  it('leaves everything alone when nothing, or a line, is being dragged', () => {
    expect(liveShapes([a], null)[0]).toBe(a);
    expect(liveShapes([a], { kind: 'link', id: 'l', part: 'to', at: { x: 1, y: 1 } })[0]).toBe(a);
  });
});

describe('liveLinks', () => {
  it('frees the end that is being dragged and puts it where the pointer is', () => {
    const [to] = liveLinks([line], { kind: 'link', id: 'l', part: 'to', at: { x: 7, y: 8 } }, new Map());
    expect(to).toMatchObject({ from: 'a', to: FREE, toAt: { x: 7, y: 8 } });
    const [from] = liveLinks([line], { kind: 'link', id: 'l', part: 'from', at: { x: 1, y: 2 } }, new Map());
    expect(from).toMatchObject({ from: FREE, fromAt: { x: 1, y: 2 }, to: 'b' });
  });

  it('leaves other lines and a shape drag alone', () => {
    expect(liveLinks([line], { kind: 'link', id: 'other', part: 'to', at: { x: 1, y: 1 } }, new Map())[0]).toBe(line);
    expect(liveLinks([line], { kind: 'shape', id: 'a', handle: null, dx: 1, dy: 1 }, new Map())[0]).toBe(line);
  });
});
