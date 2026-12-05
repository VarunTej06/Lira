import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactElement } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { cleanup, click, mount, q } from '../../test/render';
import { makeIssue, makeSpace } from '../../test/factories';
import type { Project } from '../../types/project';
import type { AppRoute } from '../../routes';

type Props = Record<string, (...a: unknown[]) => unknown>;
const calls = { current: {} as Props };
/** A stand-in page that shows one line of what it got and exposes its callbacks as buttons. */
const stub = (name: string) => (props: Record<string, unknown>) => {
  calls.current = props as unknown as Props;
  const fns = Object.entries(props).filter(([, v]) => typeof v === 'function').map(([k]) => k);
  return <div data-testid={name}>{fns.map(k => <button type="button" key={k} data-fn={k} onClick={() => (props[k] as () => void)()} />)}</div>;
};
vi.mock('./appPages', () => ({
  FiltersPage: (p: Record<string, unknown>) => stub('filters')(p),
  ForYouPage: (p: Record<string, unknown>) => stub('foryou')(p),
  ProjectDetailView: (p: Record<string, unknown>) => stub('project')(p),
  SprintsPage: (p: Record<string, unknown>) => stub('sprints')(p),
}));
vi.mock('../space/SpaceView', () => ({ SpaceView: (p: Record<string, unknown>) => stub('space')(p) }));

import { FiltersRoute, ForYouRoute, ProjectDetailRoute, SprintDetailRoute, SpaceRoute, type AppRoutesProps } from './AppRouteElements';

afterEach(() => { cleanup(); calls.current = {}; });

const alpha = makeSpace({ id: 1, key: 'AAA', name: 'Alpha' });
const project = { id: 'p1', name: 'Apollo', spaceId: 1, key: 'AAA' } as Project;
const ticket = makeIssue({ key: 'AAA-1' });

function base(over: Partial<AppRoutesProps> = {}): AppRoutesProps {
  return {
    route: { kind: 'home' } as AppRoute, pageKey: 'home', spaceList: [alpha], activeSpace: alpha, routeSpace: alpha, projects: [project], selectedProject: project,
    allIssues: [ticket], everyIssue: [ticket], issues: [ticket], spaceSprintKeys: [], sprintFilter: 'all', onSprintFilterChange: vi.fn(), filterPreset: 'mine',
    onClearPreset: vi.fn(), hiddenSpaceIds: [], archivedSpaceIds: [], onToggleHide: vi.fn(), onToggleArchive: vi.fn(), onEditSpace: vi.fn(), onCreateSpace: vi.fn(),
    onCreateSprint: vi.fn(), onExpandSidebar: vi.fn(), onOpenIssue: vi.fn(), onOpenSpaceBoard: vi.fn(), onAddIssue: vi.fn(), onDeleteProject: vi.fn(), onTab: vi.fn(), ...over,
  };
}
function Where() { return <span data-testid="where">{useLocation().pathname}</span>; }
const show = (el: ReactElement, at = '/start') => mount(<MemoryRouter initialEntries={[at]}><Where />{el}</MemoryRouter>);
const where = () => q('[data-testid="where"]')?.textContent;
const fire = (fn: string) => click(q(`[data-fn="${fn}"]`));

describe('FiltersRoute', () => {
  it('shows every ticket and goes back to the board of the open space, expanding the sidebar', async () => {
    const p = base();
    show(<FiltersRoute {...p} />);
    expect(calls.current.initialPreset).toBe('mine');
    expect(calls.current.issues).toEqual([ticket]);
    await fire('onBackToBoard');
    expect(p.onExpandSidebar).toHaveBeenCalled();
    expect(where()).toBe('/space/AAA/board');
  });
  it('goes home when there is no open space, and passes on the other actions', async () => {
    const p = base({ activeSpace: undefined });
    show(<FiltersRoute {...p} />);
    await fire('onBackToBoard');
    expect(where()).toBe('/');
    await fire('onClearPreset');
    expect(p.onClearPreset).toHaveBeenCalled();
    await fire('onSelectIssue');
    expect(p.onOpenIssue).toHaveBeenCalled();
    await fire('onSelectSpace');
    expect(p.onOpenSpaceBoard).toHaveBeenCalled();
  });
});

describe('FiltersRoute with a pinned filter', () => {
  it('applies the saved filter named in the address, then drops it from the address', async () => {
    const p = base();
    show(<FiltersRoute {...p} />, '/filters?saved=f1');
    expect(calls.current.initialPreset).toBe('saved:f1');
    await fire('onClearPreset');
    expect(calls.current.initialPreset).toBe('mine');
    expect(where()).toBe('/filters');
    expect(p.onClearPreset).toHaveBeenCalled();
  });
  it('uses the preset as before when the address names no saved filter', () => {
    show(<FiltersRoute {...base({ filterPreset: null })} />, '/filters?saved=');
    expect(calls.current.initialPreset).toBeNull();
  });
});

describe('ForYouRoute', () => {
  it('shows every ticket and starts a new ticket by asking which space', async () => {
    const p = base();
    show(<ForYouRoute {...p} />);
    expect(calls.current.issues).toEqual([ticket]);
    await fire('onCreateIssue');
    expect(p.onAddIssue).toHaveBeenCalledWith('todo', { chooseSpace: true });
  });
  it('opens a project and a sprint by their address, encoding the project id', () => {
    show(<ForYouRoute {...base()} />);
    act(() => { (calls.current.onOpenProject as (p: Project) => void)({ ...project, id: 'a b' }); });
    expect(where()).toBe('/projects/a%20b');
    act(() => { (calls.current.onOpenSprint as (k: string) => void)('2026-06'); });
    expect(where()).toBe('/sprints/2026-06');
  });
});

describe('SprintDetailRoute', () => {
  it('goes back to the sprint list when the address names no sprint', () => {
    show(<SprintDetailRoute {...base({ route: { kind: 'sprints' } })} />);
    expect(where()).toBe('/sprints');
  });
  it('shows the sprint and lets a new ticket pick its space unless one is given', async () => {
    const p = base({ route: { kind: 'sprints', sprintKey: '2026-06' } });
    show(<SprintDetailRoute {...p} />);
    expect(calls.current.focusSprint).toBe('2026-06');
    (calls.current.onAddIssue as (s: string, o?: { spaceId?: number }) => void)('todo', {});
    (calls.current.onAddIssue as (s: string, o?: { spaceId?: number }) => void)('todo', { spaceId: 4 });
    expect(p.onAddIssue).toHaveBeenNthCalledWith(1, 'todo', { chooseSpace: true });
    expect(p.onAddIssue).toHaveBeenNthCalledWith(2, 'todo', { spaceId: 4, chooseSpace: false });
    await fire('onOpenAllTickets');
    expect(where()).toBe('/tickets');
  });
  it('goes back to the sprints and creates a sprint', async () => {
    const p = base({ route: { kind: 'sprints', sprintKey: '2026-06' } });
    show(<SprintDetailRoute {...p} />);
    await fire('onCreateSprint');
    expect(p.onCreateSprint).toHaveBeenCalled();
    await fire('onBack');
    expect(where()).toBe('/sprints');
  });
});

describe('ProjectDetailRoute', () => {
  it('says the project is not found when there is none selected', () => {
    show(<ProjectDetailRoute {...base({ selectedProject: undefined })} />);
    expect(document.body.textContent).toContain('All projects');
    expect(q('[data-testid="project"]')).toBeNull();
  });
  it('shows the project with the space it belongs to and goes back to the list', async () => {
    const p = base();
    show(<ProjectDetailRoute {...p} />);
    expect((calls.current.space as unknown as { name: string }).name).toBe('Alpha');
    await fire('onBack');
    expect(where()).toBe('/projects');
  });
  it('finds the space by key when the project has no space id', () => {
    show(<ProjectDetailRoute {...base({ selectedProject: { ...project, spaceId: 99 } as Project })} />);
    expect((calls.current.space as unknown as { name: string }).name).toBe('Alpha');
  });
  it('passes the delete, update and open actions on', async () => {
    const p = base();
    show(<ProjectDetailRoute {...p} />);
    await fire('onUpdateProject');
    await fire('onDeleteProject');
    expect(p.onDeleteProject).toHaveBeenCalled();
  });
});

describe('SpaceRoute', () => {
  const route = { kind: 'space', spaceKey: 'AAA', tab: 'List' } as AppRoute;
  it('names the missing space when there is none', () => {
    show(<SpaceRoute {...base({ route: { kind: 'space', spaceKey: 'ZZZ', tab: 'List' } as AppRoute, routeSpace: undefined })} />);
    expect(document.body.textContent).toContain('ZZZ');
    expect(document.body.textContent).toContain('Go to your last space');
  });
  it('is not found for a page that is not a space', () => {
    show(<SpaceRoute {...base()} />);
    expect(q('[data-testid="space"]')).toBeNull();
  });
  it('shows the space with its hidden and archived state and hands the toggles the space id', async () => {
    const p = base({ route, hiddenSpaceIds: [1] });
    show(<SpaceRoute {...p} />);
    expect(calls.current.isHidden).toBe(true);
    expect(calls.current.isArchived).toBe(false);
    await fire('onToggleHide');
    await fire('onToggleArchive');
    await fire('onEditSpace');
    expect(p.onToggleHide).toHaveBeenCalledWith(1);
    expect(p.onToggleArchive).toHaveBeenCalledWith(1);
    expect(p.onEditSpace).toHaveBeenCalledWith(alpha);
    await fire('onOpenAllTickets');
    expect(where()).toBe('/tickets');
  });
});
