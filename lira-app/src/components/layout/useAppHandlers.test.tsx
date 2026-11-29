import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { cleanup, click, mount, q } from '../../test/render';
import { makeSpace } from '../../test/factories';
import type { AppRoute } from '../../routes';
import type { Project } from '../../types/project';

const removeProjectData = vi.fn();
const projects = [{ id: 'p1', name: 'Apollo' }, { id: 'p2', name: 'Gemini' }] as Project[];
vi.mock('../../hooks/projectCleanup', () => ({ removeProjectData: (id: string) => removeProjectData(id) }));
vi.mock('../../hooks/useProjects', () => ({ useProjects: () => projects }));

import { useAppRoute, useFilterState, useProjectActions, useShellEffects } from './useAppHandlers';

afterEach(() => { cleanup(); removeProjectData.mockReset(); vi.restoreAllMocks(); document.title = ''; });

function Shell({ route, collapse }: { route: AppRoute; collapse: (c: boolean) => void }) {
  useShellEffects(route, collapse);
  return null;
}

describe('useShellEffects', () => {
  it('puts the page name in the browser tab title', () => {
    mount(<Shell route={{ kind: 'forYou' }} collapse={vi.fn()} />);
    expect(document.title).toBe('For you · Liraspaces');
  });
  it('folds the sidebar away when the Filters page opens, and not for other pages', () => {
    const collapse = vi.fn();
    mount(<Shell route={{ kind: 'filters' }} collapse={collapse} />);
    expect(collapse).toHaveBeenCalledWith(true);
    cleanup();
    const other = vi.fn();
    mount(<Shell route={{ kind: 'tickets' }} collapse={other} />);
    expect(other).not.toHaveBeenCalled();
  });
});

function Projects({ route, navigate }: { route: AppRoute; navigate: (to: string) => void }) {
  const p = useProjectActions([makeSpace()], route, navigate as never);
  return (
    <div>
      <span data-testid="sel">{p.selectedProject?.name ?? 'none'}</span>
      <button type="button" data-testid="del" onClick={() => p.handleDeleteProject('p1')} />
    </div>
  );
}

describe('useProjectActions', () => {
  it('finds the project named in the address', () => {
    mount(<Projects route={{ kind: 'projects', projectId: 'p2' }} navigate={vi.fn()} />);
    expect(q('[data-testid="sel"]')?.textContent).toBe('Gemini');
  });
  it('selects nothing for another page or an unknown project id', () => {
    mount(<Projects route={{ kind: 'projects', projectId: 'zzz' }} navigate={vi.fn()} />);
    expect(q('[data-testid="sel"]')?.textContent).toBe('none');
    cleanup();
    mount(<Projects route={{ kind: 'tickets' }} navigate={vi.fn()} />);
    expect(q('[data-testid="sel"]')?.textContent).toBe('none');
  });
  it('deletes a project and leaves its page when it was the open one', async () => {
    removeProjectData.mockReturnValue(true);
    const navigate = vi.fn();
    mount(<Projects route={{ kind: 'projects', projectId: 'p1' }} navigate={navigate} />);
    await click(q('[data-testid="del"]'));
    expect(removeProjectData).toHaveBeenCalledWith('p1');
    expect(navigate).toHaveBeenCalledWith('/projects');
  });
  it('stays where it is when a project other than the open one is deleted, and logs a failed removal', async () => {
    removeProjectData.mockReturnValue(false);
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const navigate = vi.fn();
    mount(<Projects route={{ kind: 'projects', projectId: 'p2' }} navigate={navigate} />);
    await click(q('[data-testid="del"]'));
    expect(navigate).not.toHaveBeenCalled();
    expect(err).toHaveBeenCalledWith('Failed to remove project');
  });
});

function Filters({ navigate }: { navigate: (to: string) => void }) {
  const f = useFilterState(navigate as never);
  return (
    <div>
      <span data-testid="f">{`${f.filterPreset}|${f.sprintFilter}`}</span>
      <button type="button" data-testid="apply" onClick={() => f.handleApplyFilter('mine')} />
      <button type="button" data-testid="sprint" onClick={() => f.setSprintFilter('2026-06')} />
    </div>
  );
}

describe('useFilterState', () => {
  it('starts with no preset and every sprint', () => {
    mount(<Filters navigate={vi.fn()} />);
    expect(q('[data-testid="f"]')?.textContent).toBe('null|all');
  });
  it('opens the Filters page with the chosen preset applied', async () => {
    const navigate = vi.fn();
    mount(<Filters navigate={navigate} />);
    await click(q('[data-testid="apply"]'));
    expect(navigate).toHaveBeenCalledWith('/filters');
    expect(q('[data-testid="f"]')?.textContent).toBe('mine|all');
  });
  it('remembers the sprint filter', async () => {
    mount(<Filters navigate={vi.fn()} />);
    await click(q('[data-testid="sprint"]'));
    expect(q('[data-testid="f"]')?.textContent).toBe('null|2026-06');
  });
});

function Route() {
  const r = useAppRoute();
  return <span data-testid="r">{`${r.route.kind}|${r.activeTab}|${r.pageKey}`}</span>;
}
const at = (path: string) => mount(<MemoryRouter initialEntries={[path]}><Route /></MemoryRouter>);

describe('useAppRoute', () => {
  it('reads the page, its tab and a key that changes with the space', () => {
    at('/space/abc/list');
    expect(q('[data-testid="r"]')?.textContent).toBe('space|List|space:ABC');
  });
  it('uses the page kind as the key for a global page', () => {
    at('/for-you');
    expect(q('[data-testid="r"]')?.textContent).toBe('forYou|ForYou|forYou');
  });
  it('treats an unknown address as home', () => {
    at('/nowhere/at/all');
    expect(q('[data-testid="r"]')?.textContent?.startsWith('home|')).toBe(true);
  });
});
