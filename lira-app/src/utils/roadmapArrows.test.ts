import { describe, expect, it } from 'vitest';
import { dependencyArrows } from './roadmapArrows';
import { computeRange, type Roadmap, type RoadmapItem } from './roadmapUtils';

const item = (id: string, start: string, end: string, deps: string[] = []): RoadmapItem => ({
  id, title: id, lane: 'Core', status: 'planned', start, end, progress: 0, deps, children: [],
} as unknown as RoadmapItem);

const a = item('a', '2026-11-02', '2026-11-04');
const b = item('b', '2026-11-10', '2026-11-12', ['a']);
const range = computeRange({ items: [a, b], milestones: [] } as unknown as Roadmap, new Date(2026, 10, 5));
const layout = (over = {}) => ({ range, ppd: 20, yOf: new Map([['a', 0], ['b', 40]]), conflictKey: new Set<string>(), ...over });

describe('dependencyArrows', () => {
  it('draws one elbow from the end of the earlier bar to the start of the later one', () => {
    const [arrow] = dependencyArrows([a, b], i => i, layout());
    expect(arrow.id).toBe('a>b');
    expect(arrow.conflict).toBe(false);
    expect(arrow.d).toMatch(/^M\d+,20 H\d+ V60 H\d+$/);
  });

  it('flags a dependency that runs backwards', () => {
    const [arrow] = dependencyArrows([a, b], i => i, layout({ conflictKey: new Set(['a>b']) }));
    expect(arrow.conflict).toBe(true);
  });

  it('detours when the next bar starts before the previous one ends', () => {
    const early = item('b', '2026-11-03', '2026-11-05', ['a']);
    const [arrow] = dependencyArrows([a, early], i => i, layout());
    expect(arrow.d.split(' ')).toHaveLength(6);
  });

  it('skips items whose lane is collapsed and uses the dragged position', () => {
    expect(dependencyArrows([a, b], i => i, layout({ yOf: new Map([['a', 0]]) }))).toEqual([]);
    const [moved] = dependencyArrows([a, b], i => (i.id === 'b' ? { ...i, start: '2026-11-20' } : i), layout());
    const [still] = dependencyArrows([a, b], i => i, layout());
    expect(moved.d).not.toBe(still.d);
  });
});
