import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { byText, cleanup, click, mount, press, q, qa, settle } from '../../test/render';
import { makeSpace } from '../../test/factories';
import type { Project } from '../../types/project';
import { currentSprintKey, shiftSprint } from '../../utils/sprintUtils';
import { currentRequest, finish } from '../common/dialogStore';
import { must } from '../../utils/must';
import { LeftSidebar } from './LeftSidebar';

afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });
beforeEach(() => { localStorage.clear(); });

const alpha = makeSpace({ id: 1, key: 'AAA', name: 'Alpha' });
const beta = makeSpace({ id: 2, key: 'BBB', name: 'Beta' });
const gamma = makeSpace({ id: 3, key: 'CCC', name: 'Gamma' });
const project = { id: 'p1', name: 'Apollo', spaceId: 1 } as Project;
const OLD = shiftSprint(currentSprintKey(), -1);

type Props = Parameters<typeof LeftSidebar>[0];
function show(over: Partial<Props> = {}) {
  const h = {
    onSpaceSelect: vi.fn(), onCreateSpace: vi.fn(), onEditSpace: vi.fn(), onNavigateToProjects: vi.fn(), onNavigateToForYou: vi.fn(),
    onSelectProject: vi.fn(), onCreateProject: vi.fn(), onDeleteProject: vi.fn(), onSelectSprint: vi.fn(), onCreateSprint: vi.fn(), onDeleteSprint: vi.fn(),
    onToggleHideSpace: vi.fn(), onToggleArchiveSpace: vi.fn(), onUnhideAllSpaces: vi.fn(), setSidebarCollapsed: vi.fn(),
  };
  mount(
    <MemoryRouter>
      <LeftSidebar spaces={[alpha, beta, gamma]} activeSpaceId={1} activeTab="List" projects={[project]} sprintKeys={[OLD, currentSprintKey()]}
        sprintCounts={{ [OLD]: { done: 1, total: 3 } }} {...h} {...over} />
    </MemoryRouter>,
  );
  return h;
}
const btn = (label: string | RegExp) => must(byText('button', label));
const answer = async (ok: boolean) => { const r = must(currentRequest()); finish(r, ok); await settle(5); };

describe('LeftSidebar navigation and sections', () => {
  it('lists the navigation items and goes to the page of the one pressed', async () => {
    const h = show();
    await click(btn('Projects'));
    expect(h.onNavigateToProjects).toHaveBeenCalled();
    await click(btn('For you'));
    expect(h.onNavigateToForYou).toHaveBeenCalled();
  });
  it('lists spaces, projects and sprints with their counts', () => {
    show();
    const text = document.body.textContent ?? '';
    for (const part of ['Alpha', 'Beta', 'Apollo', '1/3', 'Spaces', 'Projects', 'Sprints', 'Hidden Spaces']) expect(text).toContain(part);
    expect(document.body.textContent).toContain('No hidden spaces');
  });
  it('selects a space and opens a project, and sprint', async () => {
    const h = show();
    await click(btn('Beta'));
    expect(h.onSpaceSelect).toHaveBeenCalledWith(2);
    await click(q('button[title="Apollo"]'));
    expect(h.onSelectProject).toHaveBeenCalledWith(project);
    await click(btn(/1\/3/));
    expect(h.onSelectSprint).toHaveBeenCalledWith(OLD);
  });
  it('adds a space, a project and a sprint from the section headers', async () => {
    const h = show();
    await click(q('button[aria-label="New space"]'));
    await click(q('button[aria-label="New project"]'));
    await click(q('button[aria-label="New sprint"]'));
    expect([h.onCreateSpace, h.onCreateProject, h.onCreateSprint].every(f => f.mock.calls.length === 1)).toBe(true);
  });
  it('folds a section and remembers it', async () => {
    show();
    await click(q('button[title="Minimise Projects"]'));
    expect(q('button[title="Expand Projects"]')).not.toBeNull();
    expect(localStorage.getItem('lira_sidebar_section_projects')).toBe('false');
  });
  it('shows the empty messages when there is nothing', () => {
    show({ spaces: [], projects: [], sprintKeys: [] });
    const text = document.body.textContent ?? '';
    expect(text).toContain('No active spaces');
    expect(text).toContain('No projects yet');
  });
  it('shows older sprints on request and hides them again', async () => {
    const old = shiftSprint(currentSprintKey(), -5);
    show({ sprintKeys: [old, OLD, currentSprintKey()] });
    await click(btn('Show all 3 sprints'));
    expect(byText('button', 'Show fewer')).toBeDefined();
    await click(btn('Show fewer'));
    expect(byText('button', /Show all 3 sprints/)).toBeDefined();
  });
});

describe('LeftSidebar row menus', () => {
  it('stars a space into its own Starred list', async () => {
    show();
    await click(qa('button[aria-label="Space actions"]')[1]);
    await click(btn('Add to starred'));
    expect(document.body.textContent).toContain('Starred');
  });
  it('edits, hides and archives a space from its menu', async () => {
    const h = show();
    await click(qa('button[aria-label="Space actions"]')[1]);
    await click(btn('Space settings'));
    expect(h.onEditSpace).toHaveBeenCalledWith(beta);
    await click(qa('button[aria-label="Space actions"]')[1]);
    await click(btn('Hide space'));
    expect(h.onToggleHideSpace).toHaveBeenCalledWith(2);
    await click(qa('button[aria-label="Space actions"]')[1]);
    await click(btn('Archive space'));
    expect(h.onToggleArchiveSpace).toHaveBeenCalledWith(2);
  });
  it('closes an open menu on Escape and on a click elsewhere', async () => {
    show();
    await click(qa('button[aria-label="Space actions"]')[0]);
    expect(q('button[aria-label="Space actions"][aria-expanded="true"]')).not.toBeNull();
    await press('Escape');
    expect(q('button[aria-label="Space actions"][aria-expanded="true"]')).toBeNull();
    await click(qa('button[aria-label="Space actions"]')[0]);
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await settle(5);
    expect(q('button[aria-label="Space actions"][aria-expanded="true"]')).toBeNull();
  });
  it('deletes a project once the person confirms, and keeps it when they refuse', async () => {
    const h = show();
    await click(q('button[aria-label="Project actions"]'));
    await click(btn('Delete project'));
    await answer(false);
    expect(h.onDeleteProject).not.toHaveBeenCalled();
    await click(q('button[aria-label="Project actions"]'));
    await click(btn('Delete project'));
    await answer(true);
    expect(h.onDeleteProject).toHaveBeenCalledWith(project);
  });
  it('opens a project from its menu', async () => {
    const h = show();
    await click(q('button[aria-label="Project actions"]'));
    await click(btn('Open project'));
    expect(h.onSelectProject).toHaveBeenCalledWith(project);
  });
  it('deletes a past sprint after confirming, and explains why the current one stays', async () => {
    const h = show();
    await click(qa('button[aria-label="Sprint actions"]')[1]);
    await click(btn('Delete sprint'));
    expect(String(must(currentRequest()).message)).toContain('3 tickets move');
    await answer(true);
    expect(h.onDeleteSprint).toHaveBeenCalledWith(OLD);
    await click(qa('button[aria-label="Sprint actions"]')[0]);
    expect(document.body.textContent).toContain('always exist, so they cannot be deleted');
  });
  it('says so when a sprint with no tickets is deleted', async () => {
    show({ sprintKeys: [OLD], sprintCounts: {} });
    await click(q('button[aria-label="Sprint actions"]'));
    await click(btn('Delete sprint'));
    expect(String(must(currentRequest()).message)).toContain('It has no tickets');
    await answer(false);
  });
});

describe('LeftSidebar hidden and archived spaces', () => {
  it('lists hidden spaces and offers to unhide them all or edit them', async () => {
    const h = show({ hiddenSpaceIds: [3] });
    expect(document.body.textContent).toContain('Gamma');
    await click(q('button[aria-label="Hidden spaces options"]'));
    await click(btn('Unhide all spaces'));
    expect(h.onUnhideAllSpaces).toHaveBeenCalled();
    await click(q('button[aria-label="Hidden spaces options"]'));
    await click(btn('Space settings'));
    expect(h.onEditSpace).toHaveBeenCalledWith(gamma);
  });
  it('folds the hidden list', async () => {
    show({ hiddenSpaceIds: [3] });
    await click(btn(/Hidden Spaces/));
    expect(document.body.textContent).not.toContain('Gamma');
  });
  it('shows archived spaces only when there are some, folded until opened', async () => {
    show({ archivedSpaceIds: [3] });
    expect(document.body.textContent).toContain('Archived Spaces');
    expect(document.body.textContent).not.toContain('Gamma');
    await click(btn(/Archived Spaces/));
    expect(document.body.textContent).toContain('Gamma');
  });
  it('has no Archived section without archived spaces', () => {
    show();
    expect(document.body.textContent).not.toContain('Archived Spaces');
  });
});

describe('LeftSidebar collapsing', () => {
  it('collapses to the rail through the parent and remembers it', async () => {
    const h = show();
    await click(q('button[aria-label="Collapse sidebar"]'));
    expect(h.setSidebarCollapsed).toHaveBeenCalledWith(true);
    expect(localStorage.getItem('lira_sidebar_collapsed')).toBe('true');
    await settle(320);
  });
  it('keeps its own collapsed state when the parent does not supply one', async () => {
    show({ setSidebarCollapsed: undefined });
    await click(q('button[aria-label="Collapse sidebar"]'));
    expect(q('button[aria-label="Expand sidebar"]')).not.toBeNull();
    await settle(320);
    await click(q('button[aria-label="Expand sidebar"]'));
    expect(q('button[aria-label="Collapse sidebar"]')).not.toBeNull();
    await settle(320);
  });
  it('draws the rail with icon shortcuts, a new-space button and every space', async () => {
    const h = show({ sidebarCollapsed: true, hiddenSpaceIds: [3] });
    expect(q('button[aria-label="Expand sidebar"]')).not.toBeNull();
    expect(q('button[title="Projects"]')).not.toBeNull();
    await click(q('button[title="Projects"]'));
    expect(h.onNavigateToProjects).toHaveBeenCalled();
    await click(q('button[aria-label="New space"]'));
    expect(h.onCreateSpace).toHaveBeenCalled();
    await click(q('button[title="Beta"]'));
    expect(h.onSpaceSelect).toHaveBeenCalledWith(2);
    expect(q('button[title="[Hidden] Gamma"]')).not.toBeNull();
  });
  it('opens the sidebar again when a space is chosen from a page that is not a space', async () => {
    const h = show({ sidebarCollapsed: true, activeTab: 'ForYou' });
    await click(q('button[title="Beta"]'));
    expect(h.setSidebarCollapsed).toHaveBeenCalledWith(false);
  });
});

describe('LeftSidebar on a phone', () => {
  const phone = () => vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 1023px)', addEventListener: () => undefined, removeEventListener: () => undefined }));
  it('shows only a menu button until it is opened, then a drawer that closes on the backdrop', async () => {
    phone();
    show();
    expect(q('aside')).toBeNull();
    await click(q('[data-testid="open-menu"]'));
    expect(q('aside')).not.toBeNull();
    await click(q('div[aria-hidden].fixed'));
    expect(q('aside')).toBeNull();
  });
  it('shows the full list even if the saved state is collapsed, and collapsing closes the drawer', async () => {
    phone();
    show({ sidebarCollapsed: true });
    await click(q('[data-testid="open-menu"]'));
    expect(q('button[aria-label="Collapse sidebar"]')).not.toBeNull();
    await click(q('button[aria-label="Collapse sidebar"]'));
    expect(q('aside')).toBeNull();
    await settle(320);
  });
});

describe('LeftSidebar customising', () => {
  it('opens the customise dialog from the footer', async () => {
    show();
    await click(btn(/Customise sidebar/));
    expect(document.body.textContent).toMatch(/Customise/);
    expect(document.body.textContent).toContain('Customise your sidebar');
  });
});
