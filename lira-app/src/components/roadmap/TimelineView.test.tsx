import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import type { Roadmap, RoadmapItem } from '../../utils/roadmapUtils';
import { cleanup, mount, q, qa, settle } from '../../test/render';
import { TimelineView } from './TimelineView';
import { must } from '../../utils/must';

afterEach(cleanup);

const item = (over: Partial<RoadmapItem> = {}): RoadmapItem => ({
  id: 'i1', title: 'Board v2', lane: 'Core', status: 'inprogress', start: '2026-11-02', end: '2026-11-20', progress: 30,
  deps: [], children: [], owner: 'vy', ...over,
});
const roadmap = (items: RoadmapItem[]): Roadmap => ({
  id: 'r', name: 'Plan', lanes: ['Core', 'Quality'], items,
  milestones: [{ id: 'm1', title: 'Beta', date: '2026-11-15', kind: 'release' }, { id: 'm2', title: 'Decision', date: '2026-11-10', kind: 'milestone' }],
} as unknown as Roadmap);

function show(over: { items?: RoadmapItem[]; showDeps?: boolean; collapsedLanes?: string[] } = {}) {
  const items = over.items ?? [item(), item({ id: 'i2', title: 'Tests', start: '2026-11-21', end: '2026-11-25', deps: ['i1'] })];
  const h = { onToggleLane: vi.fn(), onChangeItem: vi.fn(), onOpenItem: vi.fn(), onOpenMilestone: vi.fn() };
  mount(<TimelineView roadmap={roadmap(items)} items={items} issues={[]} zoom="weeks" showDeps={over.showDeps ?? true} collapsedLanes={over.collapsedLanes ?? []} scrollToTodayKey={0} {...h} />);
  return { ...h, items };
}

const bar = (title: string) => must(qa('[title]').find(el => must(el.getAttribute('title')).startsWith(`${title}\n`)));
const pointer = (type: string, x: number, target: EventTarget) =>
  act(async () => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, button: 0 })); });

describe('TimelineView', () => {
  it('lists the lanes and items in the label column and the milestones above', async () => {
    show();
    await settle();
    const text = document.body.textContent ?? '';
    for (const word of ['Work item', 'Milestones & releases', 'Core', 'Board v2', 'Tests', 'Beta', 'Decision']) expect(text).toContain(word);
    expect(text).toContain('VY');
  });

  it('draws one bar per item with its progress in the tooltip', async () => {
    show();
    await settle();
    expect(bar('Board v2').getAttribute('title')).toContain('30%');
    expect(bar('Tests')).toBeTruthy();
  });

  it('draws a dependency arrow only when dependencies are on', async () => {
    show();
    await settle();
    expect(qa('svg path[marker-end]')).toHaveLength(1);
    cleanup();
    show({ showDeps: false });
    await settle();
    expect(q('svg path[marker-end]')).toBeNull();
  });

  it('opens the lane toggle, the item and the milestone', async () => {
    const h = show();
    await settle();
    await act(async () => { must(qa('button').find(b => b.textContent?.includes('Core'))).click(); });
    expect(h.onToggleLane).toHaveBeenCalledWith('Core');
    await act(async () => { must(qa('button[title="Tests"]')[0]).click(); });
    expect(h.onOpenItem).toHaveBeenCalledWith('i2');
    await act(async () => { must(qa('button').find(b => b.getAttribute('title')?.startsWith('Beta'))).click(); });
    expect(h.onOpenMilestone).toHaveBeenCalledWith('m1');
  });

  it('opens the item when a bar is pressed and released without moving', async () => {
    const h = show();
    await settle();
    await pointer('pointerdown', 100, bar('Board v2'));
    await pointer('pointerup', 100, window);
    expect(h.onOpenItem).toHaveBeenCalledWith('i1');
    expect(h.onChangeItem).not.toHaveBeenCalled();
  });

  it('moves the item by the days dragged', async () => {
    const h = show();
    await settle();
    await pointer('pointerdown', 100, bar('Board v2'));
    await pointer('pointermove', 100 + 400, window);
    await pointer('pointerup', 100 + 400, window);
    expect(h.onOpenItem).not.toHaveBeenCalled();
    const moved = h.onChangeItem.mock.calls[0][0] as RoadmapItem;
    expect(moved.id).toBe('i1');
    expect(moved.start > '2026-11-02').toBe(true);
  });
});
