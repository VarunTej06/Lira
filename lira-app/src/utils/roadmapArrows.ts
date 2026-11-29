import { type computeRange, parseDay, xOf, type RoadmapItem } from './roadmapUtils';
import { must } from './must';

export interface Arrow { id: string; d: string; conflict: boolean }

interface ArrowLayout {
  range: ReturnType<typeof computeRange>;
  ppd: number;
  /** Top of each visible item's row, by item id. Items in a collapsed lane have none and get no arrow. */
  yOf: Map<string, number>;
  /** "from>to" of the dependencies that run backwards in time. */
  conflictKey: Set<string>;
}

/** The elbow path from the end of one bar to the start of the next; it detours when the next bar starts too soon to fit a straight run. */
function elbowPath(x1: number, ya: number, x2: number, yb: number): string {
  const mid = Math.max(x1 + 10, Math.min(x2 - 10, (x1 + x2) / 2));
  return x2 >= x1 + 14
    ? `M${x1},${ya} H${mid} V${yb} H${x2 - 1}`
    : `M${x1},${ya} H${x1 + 8} V${(ya + yb) / 2} H${x2 - 10} V${yb} H${x2 - 1}`;
}

/** One arrow per dependency between visible bars. `shown` gives where each item is drawn right now (it may be mid-drag). */
export function dependencyArrows(items: RoadmapItem[], shown: (item: RoadmapItem) => RoadmapItem, layout: ArrowLayout): Arrow[] {
  const { range, ppd, yOf, conflictKey } = layout;
  const byId = new Map(items.map(i => [i.id, shown(i)]));
  const out: Arrow[] = [];
  for (const item of items) {
    const to = must(byId.get(item.id));
    const y2 = yOf.get(item.id);
    if (y2 === undefined) continue;
    for (const depId of item.deps) {
      const from = byId.get(depId);
      const y1 = yOf.get(depId);
      if (!from || y1 === undefined) continue;
      const x1 = xOf(range, parseDay(from.end), ppd) + ppd;
      const x2 = xOf(range, parseDay(to.start), ppd);
      const id = `${depId}>${item.id}`;
      out.push({ id, d: elbowPath(x1, y1 + 20, x2, y2 + 20), conflict: conflictKey.has(id) });
    }
  }
  return out;
}
