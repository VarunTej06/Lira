import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect } from 'react';

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(async () => true),
  copy: vi.fn(async () => true),
  saved: vi.fn(),
  save: vi.fn(async () => ({ ok: true, file: 'snap.md' }) as { ok: boolean; file?: string }),
  download: vi.fn(),
  toPng: vi.fn(async () => 'data:image/png;base64,AAAA'),
}));
vi.mock('../common/dialogStore', async orig => ({ ...(await orig<typeof import('../common/dialogStore')>()), confirmDialog: mocks.confirm }));
vi.mock('../common/copyText', () => ({ copyText: mocks.copy }));
vi.mock('../common/savedToastStore', () => ({ notifySaved: mocks.saved }));
vi.mock('html-to-image', () => ({ toPng: mocks.toPng }));
vi.mock('../../utils/dashboards/snapshot', async orig => ({
  ...(await orig<typeof import('../../utils/dashboards/snapshot')>()),
  saveSnapshotFile: mocks.save,
  downloadText: mocks.download,
  listSnapshotFiles: async () => [],
}));

import { DashboardView } from './DashboardView';
import { addDashboard, buildDashboard, readDashboards } from '../../utils/dashboards/store';
import { DEFAULT_FILTERS } from '../../utils/dashboards/types';
import { makeIssue, makeSpace } from '../../test/factories';
import { byText, cleanup, click, mount, press, q, qa, settle, typeInto } from '../../test/render';
import { must } from '../../utils/must';

const spaces = [makeSpace({ id: 1, name: 'Lira', key: 'LIRA', icon: 'L' })];
const issues = [
  makeIssue({ id: 1, spaceId: 1, status: 'todo', blocked: true, blockedByIds: [2] }),
  makeIssue({ id: 2, spaceId: 1, status: 'inprogress' }),
];

const seed = (over: Partial<ReturnType<typeof buildDashboard>> = {}, entryIds = ['stat-open']) => addDashboard({
  ...buildDashboard({ name: 'Weekly', scenario: 'custom', filters: DEFAULT_FILTERS, entryIds }), ...over,
});

function Spy({ onPlace }: { onPlace: (where: string) => void }) {
  const loc = useLocation();
  useEffect(() => { onPlace(loc.pathname); });
  return null;
}

const open = (id: string, onOpenIssue = vi.fn()) => {
  const seen = { where: '' };
  mount(
    <MemoryRouter initialEntries={[`/dashboards/${id}`]}>
      <Spy onPlace={w => { seen.where = w; }} />
      <Routes>
        <Route path="/dashboards" element={<div data-testid="all" />} />
        <Route path="/dashboards/:id" element={<DashboardView dashboardId={id} issues={issues} spaces={spaces} onOpenIssue={onOpenIssue} />} />
      </Routes>
    </MemoryRouter>,
  );
  return seen;
};
const tid = (id: string) => q(`[data-testid=${id}]`);
const item = (re: RegExp) => qa('[role=menuitem]').find(i => re.test(i.textContent ?? ''));

beforeEach(() => {
  localStorage.clear();
  for (const m of Object.values(mocks)) m.mockClear();
  mocks.confirm.mockResolvedValue(true);
  mocks.copy.mockResolvedValue(true);
  mocks.save.mockResolvedValue({ ok: true, file: 'snap.md' });
  mocks.toPng.mockResolvedValue('data:image/png;base64,AAAA');
});
afterEach(cleanup);

describe('DashboardView', () => {
  it('says so when the dashboard is missing, and goes back to the list', async () => {
    const seen = open('nope');
    expect(must(tid('dashboard-missing')).textContent).toContain('does not exist');
    await click(must(tid('dashboard-missing')).querySelector('button'));
    expect(seen.where).toBe('/dashboards');
  });

  it('shows the name and the widget count', () => {
    const d = seed();
    open(d.id);
    expect(must(tid('dashboard-name')).textContent).toBe('Weekly');
    expect(must(q('[data-testid=dashboard-view] p')).textContent).toContain('1 widget');
  });

  it('renames on Enter, ignores an empty name and cancels on Escape', async () => {
    const d = seed();
    open(d.id);
    await click(tid('dashboard-name'));
    await typeInto(q<HTMLInputElement>('[data-testid=dashboard-name-input]'), '  Renamed  ');
    await press('Enter', must(tid('dashboard-name-input')));
    expect(readDashboards()[0].name).toBe('Renamed');

    await click(tid('dashboard-name'));
    await typeInto(q<HTMLInputElement>('[data-testid=dashboard-name-input]'), '   ');
    await press('Enter', must(tid('dashboard-name-input')));
    expect(readDashboards()[0].name).toBe('Renamed');

    await click(tid('dashboard-name'));
    await typeInto(q<HTMLInputElement>('[data-testid=dashboard-name-input]'), 'Other');
    await press('Escape', must(tid('dashboard-name-input')));
    expect(tid('dashboard-name-input')).toBeNull();
    expect(readDashboards()[0].name).toBe('Renamed');
  });

  it('stars and un-stars the dashboard', async () => {
    const d = seed();
    open(d.id);
    await click(q('[aria-label="Star this dashboard"]'));
    expect(readDashboards()[0].starred).toBe(true);
    await click(q('[aria-label="Remove star"]'));
    expect(readDashboards()[0].starred).toBe(false);
  });

  it('shows one chip per alert and counts the breached ones', () => {
    const d = seed({ goals: [{ metric: 'blocked', op: 'above', value: 0 }, { metric: 'open', op: 'above', value: 99 }] as never });
    open(d.id);
    expect(qa('[data-testid=goal-chips] span')).toHaveLength(2);
    expect(must(tid('alert-badge')).textContent).toContain('1 alert');
  });

  it('shows no alert chips for a dashboard with no goals', () => {
    const d = seed();
    open(d.id);
    expect(tid('goal-chips')).toBeNull();
    expect(tid('alert-badge')).toBeNull();
  });

  it('Customise reveals Add widget, and adding a widget saves it on the dashboard', async () => {
    const d = seed();
    open(d.id);
    expect(tid('add-widget')).toBeNull();
    await click(tid('customise'));
    await click(tid('add-widget'));
    await click(q('[data-testid="add-stat-blocked"]'));
    await settle(10);
    expect(readDashboards()[0].widgets).toHaveLength(2);
    await click(tid('customise'));
    expect(tid('add-widget')).toBeNull();
  });

  it('saves the alerts the person sets', async () => {
    const d = seed();
    open(d.id);
    await click(tid('open-alerts'));
    await click(byText('button', /^Save/));
    await settle(10);
    expect(mocks.saved).toHaveBeenCalledWith('Alerts saved');
  });

  it('exports the Markdown summary and the JSON file', async () => {
    const d = seed();
    open(d.id);
    await click(tid('export-menu'));
    await click(item(/Markdown/));
    expect(mocks.download.mock.calls[0][0]).toMatch(/^weekly-\d{4}-\d{2}-\d{2}\.md$/);
    await click(tid('export-menu'));
    await click(item(/JSON/));
    const [name, body, type] = mocks.download.mock.calls[1];
    expect(name).toBe('weekly.dashboard.json');
    expect(JSON.parse(body).id).toBe(d.id);
    expect(type).toBe('application/json');
  });

  it('prints through the browser', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    const d = seed();
    open(d.id);
    await click(tid('export-menu'));
    await click(tid('export-print'));
    expect(print).toHaveBeenCalledTimes(1);
    print.mockRestore();
  });

  it('saves a picture and says so, or says it could not', async () => {
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const d = seed();
    open(d.id);
    await click(tid('export-menu'));
    await click(tid('export-png'));
    await settle(10);
    expect(mocks.saved).toHaveBeenCalledWith('Picture saved');
    mocks.toPng.mockRejectedValueOnce(new Error('boom'));
    await click(tid('export-menu'));
    await click(tid('export-png'));
    await settle(10);
    expect(mocks.saved).toHaveBeenLastCalledWith('Could not make the picture');
    expect(clicked).toHaveBeenCalledTimes(1);
    clicked.mockRestore();
  });

  it('copies a link to the dashboard, and says nothing if copying is refused', async () => {
    const d = seed();
    open(d.id);
    await click(tid('share-link'));
    expect(mocks.copy).toHaveBeenCalledWith(`${window.location.origin}/dashboards/${d.id}`);
    expect(mocks.saved).toHaveBeenCalledWith('Link copied');
    mocks.saved.mockClear();
    mocks.copy.mockResolvedValueOnce(false);
    await click(tid('share-link'));
    expect(mocks.saved).not.toHaveBeenCalled();
  });

  it('duplicates the dashboard and opens the copy', async () => {
    const d = seed();
    const seen = open(d.id);
    await click(tid('more-menu'));
    await click(item(/Duplicate/));
    const copy = must(readDashboards().find(x => x.id !== d.id));
    expect(copy.name).toBe('Weekly (copy)');
    expect(seen.where).toBe(`/dashboards/${copy.id}`);
  });

  it('deletes only after the person confirms', async () => {
    const d = seed();
    const seen = open(d.id);
    mocks.confirm.mockResolvedValueOnce(false);
    await click(tid('more-menu'));
    await click(tid('delete-dashboard'));
    expect(readDashboards()).toHaveLength(1);
    await click(tid('more-menu'));
    await click(tid('delete-dashboard'));
    await settle(10);
    expect(readDashboards()).toHaveLength(0);
    expect(seen.where).toBe('/dashboards');
  });

  it('the back arrow returns to all dashboards', async () => {
    const d = seed();
    const seen = open(d.id);
    await click(q('[aria-label="All dashboards"]'));
    expect(seen.where).toBe('/dashboards');
  });

  it('takes a snapshot now and records when it was taken', async () => {
    const d = seed();
    open(d.id);
    await click(tid('open-snapshot'));
    await click(byText('button', /take.*now/i));
    await settle(10);
    expect(mocks.save).toHaveBeenCalledTimes(1);
    expect(readDashboards()[0].snapshot?.lastRun).toBeTruthy();
  });

  it('does not record a snapshot that could not be saved', async () => {
    mocks.save.mockResolvedValue({ ok: false });
    const d = seed();
    open(d.id);
    await click(tid('open-snapshot'));
    await click(byText('button', /take.*now/i));
    await settle(10);
    expect(readDashboards()[0].snapshot?.lastRun).toBeUndefined();
  });

  it('opening a ticket from a widget list passes it on', async () => {
    const onOpenIssue = vi.fn();
    const d = seed({}, ['list-attention']);
    open(d.id, onOpenIssue);
    await settle(30);
    await click(q('[data-testid=issue-list] button'));
    expect(onOpenIssue).toHaveBeenCalledTimes(1);
  });
});
