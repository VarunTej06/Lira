import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { Roadmap, RoadmapItem } from '../../utils/roadmapUtils';
import { summarize } from '../../utils/roadmapUtils';
import type { RoadmapFilter } from '../../utils/roadmapFilter';
import { byText, choose, cleanup, click, mount, q, qa, settle, typeInto } from '../../test/render';
import { must } from '../../utils/must';

const page = vi.hoisted(() => ({ detail: vi.fn(), home: vi.fn() }));
vi.mock('./RoadmapDetail', () => ({ RoadmapDetail: (p: { roadmapId: string; onBack: () => void }) => { page.detail(p.roadmapId); return <button type="button" data-testid="detail" onClick={p.onBack}>detail {p.roadmapId}</button>; } }));
vi.mock('./RoadmapsHome', () => ({ RoadmapsHome: (p: { onOpen: (id: string) => void }) => { page.home(); return <button type="button" data-testid="home" onClick={() => p.onOpen('a b')}>home</button>; } }));

import { RoadmapTable } from './RoadmapTable';
import { RoadmapToolbar, type RoadmapPrefs } from './RoadmapToolbar';
import { RoadmapSummary } from './RoadmapSummary';
import { HorizonBoard } from './HorizonBoard';
import { RoadmapsRoute } from './RoadmapsRoute';
import { RoadmapsPage } from './RoadmapsPage';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 10, 10, 0, 0));
  vi.clearAllMocks();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const item = (id: string, over: Partial<RoadmapItem> = {}): RoadmapItem => ({
  id, title: `Epic ${id}`, lane: 'Core', status: 'planned', start: '2026-11-01', end: '2026-11-20', progress: 0, owner: 'vy', deps: [], children: [], ...over,
});
const roadmap = (items: RoadmapItem[], over: Partial<Roadmap> = {}): Roadmap => ({
  id: 'r', name: 'Plan', lanes: ['Core', 'Ops'], items, milestones: [], createdAt: '2026-10-01T00:00:00.000Z', ...over,
}) as Roadmap;

describe('RoadmapTable', () => {
  const show = (items: RoadmapItem[], all = items) => {
    const onOpenItem = vi.fn();
    mount(<RoadmapTable roadmap={roadmap(all)} items={items} issues={[]} onOpenItem={onOpenItem} />);
    return onOpenItem;
  };
  const titles = () => qa('tbody tr').map(r => must(q('td', r)).textContent ?? '');

  it('lists one row per item with progress, owner and dates', () => {
    show([item('a', { progress: 40, status: 'inprogress', epicKey: 'LIRA-9' })]);
    const row = must(q('tbody tr')).textContent ?? '';
    expect(row).toContain('LIRA-9');
    expect(row).toContain('Epic a');
    expect(row).toContain('40%');
    expect(row).toContain('vy');
  });

  it('says so when no item matches the filters', () => {
    show([]);
    expect(document.body.textContent).toContain('No items match the filters');
  });

  it('shows None for an item without an epic, an owner or dependencies', () => {
    show([item('a', { owner: undefined })]);
    expect(must(q('tbody tr')).textContent?.match(/None/g)).toHaveLength(3);
  });

  it('sorts by start date, and flips the order when the same header is pressed again', async () => {
    show([item('late', { start: '2026-12-01', end: '2026-12-05' }), item('early', { start: '2026-11-01' })]);
    expect(titles()[0]).toContain('Epic early');
    await click(byText('th button', 'Start'));
    expect(titles()[0]).toContain('Epic late');
  });

  it('sorts by epic title when that header is pressed', async () => {
    show([item('b', { title: 'Beta' }), item('a', { title: 'Alpha' })]);
    await click(byText('th button', 'Epic'));
    expect(titles()[0]).toContain('Alpha');
  });

  it('sorts by progress', async () => {
    show([item('hi', { progress: 80, status: 'inprogress' }), item('lo', { progress: 10, status: 'inprogress' })]);
    await click(byText('th button', 'Progress'));
    expect(titles()[0]).toContain('Epic lo');
  });

  it('names the items a row depends on and warns when the dates clash', () => {
    const a = item('a', { title: 'Design: first', start: '2026-11-01', end: '2026-11-30' });
    const b = item('b', { deps: ['a'], start: '2026-11-10', end: '2026-11-20' });
    show([a, b]);
    const rowB = qa('tbody tr')[1];
    expect(rowB.textContent).toContain('Design');
    expect(q('svg.text-red-500', rowB)).not.toBeNull();
  });

  it('shows the raw id for a dependency that no longer exists, without a clash icon', () => {
    show([item('b', { deps: ['gone'] })]);
    const row = must(q('tbody tr'));
    expect(row.textContent).toContain('gone');
    expect(q('svg.text-red-500', row)).toBeNull();
  });

  it('opens the item that was pressed', async () => {
    const onOpenItem = show([item('a'), item('b', { start: '2026-11-05' })]);
    await click(qa('tbody tr')[1]);
    expect(onOpenItem).toHaveBeenCalledWith('b');
  });
});

describe('RoadmapToolbar', () => {
  const FILTER: RoadmapFilter = { search: '', status: 'all', lane: 'all', owner: 'all', period: 'all' };
  const PREFS: RoadmapPrefs = { view: 'timeline', zoom: 'weeks', showDeps: false, collapsed: [] };
  const show = (prefs: Partial<RoadmapPrefs> = {}, owners = ['ann', 'bob']) => {
    const h = { setPrefs: vi.fn(), setFilter: vi.fn(), onToday: vi.fn() };
    mount(<RoadmapToolbar roadmap={roadmap([])} owners={owners} prefs={{ ...PREFS, ...prefs }} filter={FILTER} {...h} />);
    return h;
  };

  it('switches the view', async () => {
    const h = show();
    await click(byText('button', 'Table'));
    expect(h.setPrefs).toHaveBeenCalledWith({ view: 'table' });
  });

  it('passes on the search text and each filter choice', async () => {
    const h = show();
    await typeInto(q<HTMLInputElement>('input[placeholder="Search roadmap"]'), 'beta');
    expect(h.setFilter).toHaveBeenLastCalledWith({ search: 'beta' });
    await choose(q<HTMLSelectElement>('select[aria-label=Period]'), 'month');
    expect(h.setFilter).toHaveBeenLastCalledWith({ period: 'month' });
    await choose(q<HTMLSelectElement>('select[aria-label=Status]'), 'done');
    expect(h.setFilter).toHaveBeenLastCalledWith({ status: 'done' });
    await choose(q<HTMLSelectElement>('select[aria-label=Lane]'), 'Ops');
    expect(h.setFilter).toHaveBeenLastCalledWith({ lane: 'Ops' });
    await choose(q<HTMLSelectElement>('select[aria-label=Owner]'), 'bob');
    expect(h.setFilter).toHaveBeenLastCalledWith({ owner: 'bob' });
  });

  it('hides the owner filter when there is only one owner', () => {
    show({}, ['ann']);
    expect(q('select[aria-label=Owner]')).toBeNull();
  });

  it('timeline: zoom, dependencies, collapse all lanes and Today', async () => {
    const h = show();
    await click(byText('button', 'months'));
    expect(h.setPrefs).toHaveBeenLastCalledWith({ zoom: 'months' });
    await click(byText('button', /Dependencies/));
    expect(h.setPrefs).toHaveBeenLastCalledWith({ showDeps: true });
    await click(byText('button', 'Collapse lanes'));
    expect(h.setPrefs).toHaveBeenLastCalledWith({ collapsed: ['Core', 'Ops'] });
    await click(byText('button', 'Today'));
    expect(h.onToday).toHaveBeenCalledTimes(1);
  });

  it('offers to expand the lanes when all are collapsed', async () => {
    const h = show({ collapsed: ['Core', 'Ops'] });
    await click(byText('button', 'Expand lanes'));
    expect(h.setPrefs).toHaveBeenLastCalledWith({ collapsed: [] });
  });

  it('planner shows lanes and Today but no zoom or dependencies', () => {
    show({ view: 'planner' });
    expect(byText('button', 'Today')).toBeTruthy();
    expect(byText('button', 'months')).toBeUndefined();
    expect(byText('button', /Dependencies/)).toBeUndefined();
  });

  it('table and Now / Next / Later have no timeline controls', () => {
    show({ view: 'table' });
    expect(byText('button', 'Today')).toBeUndefined();
  });
});

describe('RoadmapSummary', () => {
  const sum = (items: RoadmapItem[], milestones: Roadmap['milestones'] = []) => summarize(roadmap(items, { milestones }), [], new Date());
  const show = (s: ReturnType<typeof sum>, conflicts = 0) => mount(<RoadmapSummary summary={s} conflicts={conflicts} />);
  const text = () => `${must(q('[data-testid=roadmap-summary]')).textContent} ${qa('[title]', must(q('[data-testid=roadmap-summary]'))).map(e => e.getAttribute('title')).join(' ')}`;

  it('shows progress, in-progress count and the attention total including dependency conflicts', async () => {
    show(sum([item('a', { status: 'done' }), item('b', { status: 'inprogress', progress: 50 }), item('c', { status: 'blocked' })]), 2);
    await settle(800);
    const t = text();
    expect(t).toContain('1 of 3 epics done');
    expect(t).toContain('0 late · 1 blocked · 2 dependency');
  });

  it('says there is no milestone when none is scheduled', () => {
    show(sum([item('a')]));
    expect(text()).toContain('None scheduled');
  });

  it('shows the days to the next milestone, or Today', async () => {
    show(sum([item('a')], [{ id: 'm', title: 'Beta', date: '2026-11-15', kind: 'release' }]));
    await settle(800);
    expect(text()).toContain('5d');
    expect(text()).toContain('Beta');
    cleanup();
    show(sum([item('a')], [{ id: 'm', title: 'Beta', date: '2026-11-10', kind: 'release' }]));
    await settle(800);
    expect(text()).toContain('Today');
  });

  it('draws a stacked bar segment only for statuses that have items', () => {
    show(sum([item('a', { status: 'done' }), item('b')]));
    expect(qa('[title^="Done:"]')).toHaveLength(1);
    expect(qa('[title^="Blocked:"]')).toHaveLength(0);
  });
});

describe('HorizonBoard', () => {
  const show = (items: RoadmapItem[]) => {
    const onOpenItem = vi.fn();
    mount(<HorizonBoard roadmap={roadmap(items)} items={items} issues={[]} onOpenItem={onOpenItem} />);
    return onOpenItem;
  };
  const column = (title: string) => must(qa('h3').find(h => h.textContent === title)?.closest('div.rounded-2xl') as HTMLElement | undefined);

  it('puts items in Now, Next, Later and Done by how soon they start', () => {
    show([
      item('n', { status: 'inprogress' }),
      item('x', { start: '2026-12-15', end: '2026-12-30' }),
      item('l', { start: '2027-06-01', end: '2027-06-30' }),
      item('d', { status: 'done', progress: 100 }),
    ]);
    expect(column('Now').textContent).toContain('Epic n');
    expect(column('Next').textContent).toContain('Epic x');
    expect(column('Later').textContent).toContain('Epic l');
    expect(column('Done').textContent).toContain('Epic d');
  });

  it('says Nothing here for an empty column and counts each column', () => {
    show([item('n', { status: 'inprogress' })]);
    expect(column('Later').textContent).toContain('Nothing here');
    expect(column('Now').textContent).toContain('1');
  });

  it('shows dependencies and opens the card that was pressed', async () => {
    const onOpenItem = show([item('a', { status: 'inprogress', deps: ['x', 'y'] })]);
    const card = must(q('button', column('Now')));
    expect(card.textContent).toContain('2');
    await click(card);
    expect(onOpenItem).toHaveBeenCalledWith('a');
  });

  it('orders the cards of a column by start date', () => {
    show([item('b', { status: 'inprogress', start: '2026-11-05' }), item('a', { status: 'inprogress', start: '2026-11-01' })]);
    const cards = qa('button', column('Now')).map(b => b.textContent ?? '');
    expect(cards[0]).toContain('Epic a');
  });
});

describe('RoadmapsRoute and RoadmapsPage', () => {
  const route = (path: string) => mount(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/roadmaps" element={<RoadmapsRoute issues={[]} spaces={[]} />} />
        <Route path="/roadmaps/:id" element={<RoadmapsRoute issues={[]} spaces={[]} />} />
      </Routes>
    </MemoryRouter>,
  );

  it('/roadmaps shows the list', () => {
    route('/roadmaps');
    expect(q('[data-testid=home]')).not.toBeNull();
    expect(q('[data-testid=detail]')).toBeNull();
  });

  it('/roadmaps/<id> shows that roadmap, and Back returns to the list', async () => {
    route('/roadmaps/rm-1');
    expect(must(q('[data-testid=detail]')).textContent).toBe('detail rm-1');
    await click(q('[data-testid=detail]'));
    expect(q('[data-testid=home]')).not.toBeNull();
  });

  it('opening a roadmap from the list encodes its id in the address', async () => {
    route('/roadmaps');
    await click(q('[data-testid=home]'));
    expect(page.detail).toHaveBeenCalledWith('a b');
  });

  it('RoadmapsPage with no id shows the list and with an id the roadmap', () => {
    mount(<RoadmapsPage issues={[]} spaces={[]} onOpen={() => {}} onBack={() => {}} />);
    expect(page.home).toHaveBeenCalledTimes(1);
    cleanup();
    mount(<RoadmapsPage issues={[]} spaces={[]} roadmapId="z" onOpen={() => {}} onBack={() => {}} />);
    expect(page.detail).toHaveBeenCalledWith('z');
  });
});
