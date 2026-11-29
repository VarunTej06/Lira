import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Space } from '../../types/space';
import type { Roadmap, RoadmapMilestone } from '../../utils/roadmapUtils';
import { byText, choose, cleanup, click, mount, q, qa, settle, typeInto } from '../../test/render';
import { MilestoneModal, NewRoadmapModal } from './RoadmapModals';
import { must } from '../../utils/must';

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 10, 10, 10, 0, 0)); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const ms = (over: Partial<RoadmapMilestone> = {}): RoadmapMilestone => ({ id: 'm1', title: 'Beta', date: '2026-12-01', kind: 'milestone', ...over });
const btn = (t: string | RegExp) => must(byText('button', t)) as HTMLButtonElement;
const byId = (id: string) => must(document.getElementById(id));

describe('MilestoneModal', () => {
  const open = (over: Partial<Parameters<typeof MilestoneModal>[0]> = {}) => {
    const h = { onSave: vi.fn(), onDelete: vi.fn(), onClose: vi.fn() };
    mount(<MilestoneModal milestone={ms()} isNew={false} {...h} {...over} />);
    return h;
  };

  it('shows nothing when there is no milestone', () => {
    open({ milestone: null });
    expect(document.body.textContent).not.toContain('milestone');
  });

  it('says whether it is new or an edit, and only an existing one can be deleted', () => {
    open({ isNew: true });
    expect(document.body.textContent).toContain('Add milestone or release');
    expect(byText('button', /Delete/)).toBeUndefined();
    cleanup();
    open();
    expect(document.body.textContent).toContain('Edit milestone');
    expect(btn(/Delete/)).toBeTruthy();
  });

  it('saves the trimmed name and the chosen type', async () => {
    const h = open();
    await typeInto(q<HTMLInputElement>('#roadmap-modals-name-2'), '  Launch  ');
    await choose(q<HTMLSelectElement>('#roadmap-modals-type'), 'release');
    await click(btn('Save'));
    expect(h.onSave).toHaveBeenCalledWith({ id: 'm1', title: 'Launch', date: '2026-12-01', kind: 'release' });
  });

  it('will not save a blank name', async () => {
    const h = open();
    await typeInto(q<HTMLInputElement>('#roadmap-modals-name-2'), '   ');
    expect(btn('Save').disabled).toBe(true);
    await click(btn('Save'));
    expect(h.onSave).not.toHaveBeenCalled();
  });

  it('will not save without a date', () => {
    open({ milestone: ms({ date: '' }) });
    expect(btn('Save').disabled).toBe(true);
  });

  it('deletes the milestone and cancels', async () => {
    const h = open();
    await click(btn(/Delete/));
    expect(h.onDelete).toHaveBeenCalledWith('m1');
    await click(btn('Cancel'));
    expect(h.onClose).toHaveBeenCalledTimes(1);
  });
});

describe('NewRoadmapModal', () => {
  const spaces = [{ id: 1, key: 'AAA', name: 'Alpha' }, { id: 2, key: 'LIRA', name: 'Lira' }] as unknown as Space[];
  const open = (list = spaces) => {
    const h = { onCreate: vi.fn(), onClose: vi.fn() };
    mount(<NewRoadmapModal spaces={list} {...h} />);
    return h;
  };
  const created = (h: ReturnType<typeof open>) => h.onCreate.mock.calls[0][0] as Roadmap;

  it('needs a name before it can create, and has the Lira space chosen first', () => {
    open();
    expect(btn('Create roadmap').disabled).toBe(true);
    expect((byId('roadmap-modals-space-for-the-epics') as HTMLSelectElement).value).toBe('LIRA');
  });

  it('creates a blank roadmap with the typed lanes, trimmed and without empty ones', async () => {
    const h = open();
    await typeInto(q<HTMLInputElement>('#roadmap-modals-name'), 'Q1 plan');
    await typeInto(q<HTMLInputElement>('#roadmap-modals-lanes-comma-separated'), ' Web , ,API ');
    await choose(q<HTMLSelectElement>('#roadmap-modals-space-for-the-epics'), 'AAA');
    await click(btn('Create roadmap'));
    const r = created(h);
    expect(r).toMatchObject({ name: 'Q1 plan', spaceKey: 'AAA', lanes: ['Web', 'API'], items: [] });
  });

  it('creates the Lira product roadmap as a copy under the typed name, with no lane box', async () => {
    const h = open();
    await click(btn(/Lira product roadmap/));
    expect(q('#roadmap-modals-lanes-comma-separated')).toBeNull();
    await typeInto(q<HTMLInputElement>('#roadmap-modals-name'), '  My copy ');
    await click(btn('Create roadmap'));
    const r = created(h);
    expect(r.name).toBe('My copy');
    expect(r.spaceKey).toBe('LIRA');
    expect(r.items.length).toBeGreaterThan(0);
    expect(r.id).not.toBe('rm-lira');
  });

  it('keeps the seed description unless the person typed one', async () => {
    const h = open();
    await click(btn(/Lira product roadmap/));
    await typeInto(q<HTMLInputElement>('#roadmap-modals-name'), 'A');
    await typeInto(q<HTMLTextAreaElement>('#roadmap-modals-description'), ' Mine ');
    await click(btn('Create roadmap'));
    expect(created(h).description).toBe('Mine');
  });

  it('cannot create when there is no space to put the epics in', async () => {
    open([]);
    await typeInto(q<HTMLInputElement>('#roadmap-modals-name'), 'Plan');
    await settle(5);
    expect(btn('Create roadmap').disabled).toBe(true);
    expect(qa('#roadmap-modals-space-for-the-epics option')).toHaveLength(0);
  });

  it('cancels', async () => {
    const h = open();
    await click(btn('Cancel'));
    expect(h.onClose).toHaveBeenCalledTimes(1);
  });
});
