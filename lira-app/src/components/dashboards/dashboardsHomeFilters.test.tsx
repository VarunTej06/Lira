import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const mocks = vi.hoisted(() => ({ confirm: vi.fn(async () => true), alert: vi.fn(async (_opts: { title: string }) => {}), saved: vi.fn() }));
vi.mock('../common/dialogStore', async orig => ({ ...(await orig<typeof import('../common/dialogStore')>()), confirmDialog: mocks.confirm, alertDialog: mocks.alert }));
vi.mock('../common/savedToastStore', () => ({ notifySaved: mocks.saved }));
vi.mock('./DashboardView', () => ({ DashboardView: (p: { dashboardId: string }) => <div data-testid="view">{p.dashboardId}</div> }));
vi.mock('./DashboardWizard', () => ({ DashboardWizard: () => <div data-testid="wizard" /> }));

import { DashboardsPage } from './DashboardsPage';
import { DashboardsHome } from './DashboardsHome';
import { FilterControls } from './FilterControls';
import { addDashboard, buildDashboard, readDashboards } from '../../utils/dashboards/store';
import { DEFAULT_FILTERS, type DashboardFilters } from '../../utils/dashboards/types';
import { makeIssue, makeSpace } from '../../test/factories';
import { byText, cleanup, click, mount, q, qa, settle } from '../../test/render';
import { must } from '../../utils/must';

const spaces = [makeSpace({ id: 1, name: 'Lira', key: 'LIRA' }), makeSpace({ id: 2, name: 'Certs', key: 'CERT' })];
const issues = [
  makeIssue({ id: 501, spaceId: 1, status: 'todo', blocked: true, blockedByIds: [502], assignee: 'Ann', labels: ['ui', 'api'] }),
  makeIssue({ id: 502, spaceId: 1, status: 'inprogress', assignee: 'Bob' }),
];

beforeEach(() => { localStorage.clear(); for (const m of Object.values(mocks)) m.mockClear(); mocks.confirm.mockResolvedValue(true); });
afterEach(cleanup);

function Where({ onPlace }: { onPlace: (where: string, state: unknown) => void }) {
  const loc = useLocation();
  useEffect(() => { onPlace(loc.pathname + loc.search, loc.state); });
  return null;
}

describe('DashboardsPage', () => {
  const at = (path: string) => mount(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/dashboards" element={<DashboardsPage issues={issues} spaces={spaces} onOpenIssue={() => {}} />} />
        <Route path="/dashboards/:id" element={<DashboardsPage issues={issues} spaces={spaces} onOpenIssue={() => {}} />} />
      </Routes>
    </MemoryRouter>,
  );

  it('/dashboards shows the list', () => {
    at('/dashboards');
    expect(q('[data-testid=dashboards-home]')).not.toBeNull();
  });

  it('/dashboards/new shows the wizard', () => {
    at('/dashboards/new');
    expect(q('[data-testid=wizard]')).not.toBeNull();
  });

  it('/dashboards/<id> shows that dashboard', () => {
    at('/dashboards/dash-7');
    expect(must(q('[data-testid=view]')).textContent).toBe('dash-7');
  });
});

describe('DashboardsHome', () => {
  const seen = { where: '', state: undefined as unknown };
  const show = () => mount(
    <MemoryRouter initialEntries={['/dashboards']}>
      <Where onPlace={(w, s) => { seen.where = w; seen.state = s; }} />
      <Routes>
        <Route path="/dashboards" element={<DashboardsHome issues={issues} spaces={spaces} />} />
        <Route path="*" element={<div />} />
      </Routes>
    </MemoryRouter>,
  );
  const seed = (name: string, over: object = {}) => addDashboard({ ...buildDashboard({ name, scenario: 'custom', filters: DEFAULT_FILTERS, entryIds: ['stat-open'] }), ...over });
  const importFile = async (content: string) => {
    const file = new File([content], 'd.json', { type: 'application/json' });
    const input = must(q<HTMLInputElement>('[data-testid=import-input]'));
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await settle(30);
  };

  it('lists starred dashboards first, then the most recently changed', () => {
    seed('Old', { updatedAt: '2026-01-01T00:00:00.000Z' });
    seed('New', { updatedAt: '2026-06-01T00:00:00.000Z' });
    seed('Starred', { starred: true, updatedAt: '2026-02-01T00:00:00.000Z' });
    show();
    const names = qa('[data-testid=dashboard-card] h3').map(h => h.textContent);
    expect(names).toEqual(['Starred', 'New', 'Old']);
  });

  it('shows how many alerts a dashboard has right now', () => {
    seed('Alerts', { goals: [{ metric: 'blocked', op: 'above', value: 0 }] });
    show();
    expect(must(q('[data-testid=dashboard-card]')).textContent).toContain('1 alert');
  });

  it('opens a dashboard from its card, and a new one from the button', async () => {
    const d = seed('Open me');
    show();
    await click(q('[data-testid=dashboard-card] button'));
    expect(seen.where).toBe(`/dashboards/${d.id}`);
    cleanup();
    show();
    await click(q('[data-testid=new-dashboard]'));
    expect(seen.where).toBe('/dashboards/new');
  });

  it('stars, duplicates and deletes a dashboard from its card', async () => {
    const d = seed('Mine');
    show();
    await click(q('[aria-label="Star"]'));
    expect(readDashboards()[0].starred).toBe(true);
    await click(q('[aria-label="Duplicate"]'));
    expect(readDashboards().map(x => x.name)).toContain('Mine (copy)');
    expect(mocks.saved).toHaveBeenCalledWith('Dashboard duplicated');
    mocks.confirm.mockResolvedValueOnce(false);
    await click(qa('[aria-label="Delete"]')[0]);
    expect(readDashboards().some(x => x.id === d.id)).toBe(true);
    await click(qa('[aria-label="Delete"]')[0]);
    await settle(10);
    expect(readDashboards()).toHaveLength(1);
  });

  it('a planned dashboard can be adjusted in the wizard and carries its plan along', async () => {
    show();
    await click(byText('button', /Project and epic progress/));
    await click(byText('button', 'Adjust in the wizard'));
    expect(seen.where).toBe('/dashboards/new');
    expect((seen.state as { plan: { name: string } }).plan.name).toBeTruthy();
  });

  it('imports a dashboard file under new ids and opens it', async () => {
    show();
    const src = seed('Shared');
    await importFile(JSON.stringify(src));
    const copy = must(readDashboards().find(d => d.id !== src.id));
    expect(copy.name).toBe('Shared');
    expect(copy.widgets[0].id).not.toBe(src.widgets[0].id);
    expect(mocks.saved).toHaveBeenCalledWith('Dashboard imported');
    expect(seen.where).toBe(`/dashboards/${copy.id}`);
  });

  it('refuses a file that is not a dashboard, and one that is not even JSON', async () => {
    show();
    await importFile('{"hello":1}');
    await importFile('not json at all');
    expect(mocks.alert).toHaveBeenCalledTimes(2);
    expect(mocks.alert.mock.calls[0][0]).toMatchObject({ title: 'Could not import' });
    expect(readDashboards()).toHaveLength(0);
  });

  it('does nothing when no file is chosen', async () => {
    show();
    const input = must(q<HTMLInputElement>('[data-testid=import-input]'));
    Object.defineProperty(input, 'files', { value: [], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await settle(10);
    expect(mocks.alert).not.toHaveBeenCalled();
  });
});

describe('FilterControls', () => {
  const show = (value: Partial<DashboardFilters> = {}, props: { clearable?: boolean } = {}) => {
    const onChange = vi.fn();
    mount(<FilterControls value={{ ...DEFAULT_FILTERS, ...value }} onChange={onChange} issues={issues} spaces={spaces} {...props} />);
    return onChange;
  };
  const pick = async (filter: string, option: string | RegExp) => {
    await click(q(`[data-testid=filter-${filter}]`));
    await settle(30);
    await click(byText('label', option));
  };
  const last = (fn: ReturnType<typeof show>) => fn.mock.calls.at(-1)?.[0] as DashboardFilters;

  it('chooses spaces, one at a time added and removed', async () => {
    const onChange = show();
    await pick('spaces', 'Certs');
    expect(last(onChange).spaceIds).toEqual([2]);
  });

  it('removes a space that was already chosen', async () => {
    const onChange = show({ spaceIds: [1, 2] });
    await pick('spaces', 'Lira');
    expect(last(onChange).spaceIds).toEqual([2]);
  });

  it('chooses one sprint, one period and one person', async () => {
    const onChange = show();
    await pick('sprint', /Current/);
    expect(last(onChange).sprint).toBe('current');
    await pick('period', 'Last 30 days');
    expect(last(onChange).range).toBe('30d');
    await pick('people', 'Unassigned');
    expect(last(onChange).assignee).toBe('unassigned');
  });

  it('offers the names of the people who have tickets, sorted', async () => {
    show();
    await click(q('[data-testid=filter-people]'));
    await settle(30);
    const names = qa('label').map(l => l.textContent);
    expect(names).toEqual(['Everyone', 'Me', 'Unassigned', 'Ann', 'Bob']);
  });

  it('chooses priorities, types and labels, and removes one again', async () => {
    const onChange = show({ priorities: ['high'] });
    await pick('priority', 'Low');
    expect(last(onChange).priorities).toEqual(['high', 'low']);
    await pick('priority', 'High');
    expect(last(onChange).priorities).toEqual([]);
    await pick('type', 'Bugs');
    expect(last(onChange).types).toEqual(['bug']);
    await pick('labels', 'api');
    expect(last(onChange).labels).toEqual(['api']);
  });

  it('says there are no labels when the tickets have none', async () => {
    const onChange = vi.fn();
    mount(<FilterControls value={DEFAULT_FILTERS} onChange={onChange} issues={[]} spaces={[]} />);
    await click(q('[data-testid=filter-labels]'));
    await settle(30);
    expect(document.body.textContent).toContain('No labels yet');
  });

  it('shows Clear only when a filter is set, and Clear puts every filter back', async () => {
    show();
    expect(q('[data-testid=dash-clear-filters]')).toBeNull();
    cleanup();
    const onChange = show({ priorities: ['high'], sprint: 'current' });
    await click(q('[data-testid=dash-clear-filters]'));
    expect(last(onChange)).toEqual(DEFAULT_FILTERS);
  });

  it('hides Clear when the screen does not want it', () => {
    show({ priorities: ['high'] }, { clearable: false });
    expect(q('[data-testid=dash-clear-filters]')).toBeNull();
  });
});
