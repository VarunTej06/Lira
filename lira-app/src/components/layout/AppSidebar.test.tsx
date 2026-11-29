import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { byText, cleanup, click, mount, q, qa, settle } from '../../test/render';
import { makeSpace } from '../../test/factories';
import type { Project } from '../../types/project';
import { currentSprintKey, shiftSprint } from '../../utils/sprintUtils';
import { currentRequest, finish } from '../common/dialogStore';
import { must } from '../../utils/must';

const deleteSprint = vi.fn();
vi.mock('../../utils/sprintUtils', async importOriginal => ({ ...(await importOriginal<typeof import('../../utils/sprintUtils')>()), deleteSprint: (k: string, i: unknown) => deleteSprint(k, i) }));

import { AppSidebar } from './AppSidebar';

afterEach(() => { cleanup(); localStorage.clear(); deleteSprint.mockReset(); });

const alpha = makeSpace({ id: 1, key: 'AAA', name: 'Alpha' });
const project = { id: 'p 1', name: 'Apollo', spaceId: 1 } as Project;
const OLD = shiftSprint(currentSprintKey(), -1);

function Where() { const l = useLocation(); return <span data-testid="where">{l.pathname}</span>; }
type Props = Parameters<typeof AppSidebar>[0];
function Wired(props: Props) {
  const navigate = useNavigate();
  return <AppSidebar {...props} navigate={navigate} />;
}

function show(over: Partial<Props> = {}, at = '/') {
  const dialogs = { setShowCreateSpace: vi.fn(), setShowCreateProject: vi.fn(), setShowCreateSprint: vi.fn(), openEditSpace: vi.fn() };
  const h = { onSpaceSelect: vi.fn(), onDeleteProject: vi.fn(), setCollapsed: vi.fn(), toggleHideSpace: vi.fn(), toggleArchiveSpace: vi.fn(), unhideAllSpaces: vi.fn() };
  const props = {
    route: { kind: 'home' }, activeTab: 'ForYou', navigate: undefined as never, spaces: [alpha], activeSpaceId: 1, projects: [project],
    allIssues: [], sprintKeys: [OLD], sprintCounts: {}, collapsed: false, hiddenSpaceIds: [], archivedSpaceIds: [], dialogs, ...h, ...over,
  } as unknown as Props;
  mount(<MemoryRouter initialEntries={[at]}><Where /><Wired {...props} /></MemoryRouter>);
  return { dialogs, ...h };
}
const where = () => q('[data-testid="where"]')?.textContent;
const btn = (label: string | RegExp) => must(byText('button', label));

describe('AppSidebar', () => {
  it('sends every navigation item to its page', async () => {
    show();
    const pages: [string, string][] = [['Dashboards', '/dashboards'], ['Storyboards', '/mindmaps'], ['Story boxes', '/storyboxes'], ['Projects', '/projects'], ['Sprints', '/sprints'], ['Roadmaps', '/roadmaps'], ['For you', '/for-you'], ['All tickets', '/tickets']];
    for (const [label, path] of pages) {
      await click(btn(label));
      expect(where(), label).toBe(path);
    }
  });
  it('opens a project at its encoded address and a sprint at its key', async () => {
    show();
    await click(q('button[title="Apollo"]'));
    expect(where()).toBe('/projects/p%201');
    await click(btn(/0\/0/));
    expect(where()).toBe(`/sprints/${OLD}`);
  });
  it('opens the create dialogs from the section headers', async () => {
    const h = show();
    await click(q('button[aria-label="New space"]'));
    await click(q('button[aria-label="New project"]'));
    await click(q('button[aria-label="New sprint"]'));
    expect(h.dialogs.setShowCreateSpace).toHaveBeenCalledWith(true);
    expect(h.dialogs.setShowCreateProject).toHaveBeenCalledWith(true);
    expect(h.dialogs.setShowCreateSprint).toHaveBeenCalledWith(true);
  });
  it('hands project deletion to the app by project id', async () => {
    const h = show();
    await click(q('button[aria-label="Project actions"]'));
    await click(btn('Delete project'));
    finish(must(currentRequest()), true);
    await settle(5);
    expect(h.onDeleteProject).toHaveBeenCalledWith('p 1');
  });
  it('deletes a sprint with the app tickets and leaves its page when it was the open one', async () => {
    show({ route: { kind: 'sprints', sprintKey: OLD }, activeTab: 'SprintDetail', allIssues: [] }, `/sprints/${OLD}`);
    await click(qa('button[aria-label="Sprint actions"]')[0]);
    await click(btn('Delete sprint'));
    finish(must(currentRequest()), true);
    await settle(5);
    expect(deleteSprint).toHaveBeenCalledWith(OLD, []);
    expect(where()).toBe('/sprints');
  });
  it('stays on the page when a sprint that is not open is deleted', async () => {
    show({}, '/tickets');
    await click(qa('button[aria-label="Sprint actions"]')[0]);
    await click(btn('Delete sprint'));
    finish(must(currentRequest()), true);
    await settle(5);
    expect(deleteSprint).toHaveBeenCalled();
    expect(where()).toBe('/tickets');
  });
  it('edits a space through the shared dialog state', async () => {
    const h = show();
    await click(q('button[aria-label="Space actions"]'));
    await click(btn('Space settings'));
    expect(h.dialogs.openEditSpace).toHaveBeenCalledWith(alpha);
  });
});
