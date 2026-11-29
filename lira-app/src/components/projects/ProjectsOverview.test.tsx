import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '../../types/project';
import type { Space } from '../../types/space';
import { appStorage } from '../../utils/appStorage';
import { must } from '../../utils/must';
import { byText, choose, cleanup, click, mount, q, qa, typeInto } from '../../test/render';

vi.mock('../standup/StandupButton', () => ({ StandupButton: () => <button type="button">standup</button> }));

import { ProjectsOverview } from './ProjectsOverview';

afterEach(cleanup);

const spaces = [
  { id: 1, key: 'AAA', name: 'Alpha', icon: 'A', color: '#336699' },
  { id: 2, key: 'BBB', name: 'Beta', icon: 'B', color: '#336699' },
] as Space[];
const project = (over: Partial<Project>): Project => ({
  id: 'p1', name: 'Alpha Project', key: 'AAA', description: 'First', lead: 'Sam', spaceId: 1, category: 'Software Engineering',
  environments: ['Development'], repoUrl: '', createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z', ...over,
});

beforeEach(() => {
  appStorage.set('lira_projects', JSON.stringify([
    project({}),
    project({ id: 'p2', name: 'Beta Project', key: 'BBB', spaceId: 2, description: 'Second' }),
  ]));
});

const cards = () => qa('h2').map(h => h.textContent);

describe('ProjectsOverview', () => {
  it('lists the saved projects with their total', () => {
    mount(<ProjectsOverview spaces={spaces} issues={[]} />);
    expect(must(q('h1')).textContent).toBe('Projects');
    expect(document.body.textContent).toContain('2 Total');
    expect(cards()).toEqual(expect.arrayContaining(['Alpha Project', 'Beta Project']));
  });

  it('narrows the grid by search and offers to clear the filters when nothing matches', async () => {
    mount(<ProjectsOverview spaces={spaces} issues={[]} />);
    await typeInto(q<HTMLInputElement>('input[type="text"]'), 'beta');
    expect(cards()).toEqual(['Beta Project']);
    await typeInto(q<HTMLInputElement>('input[type="text"]'), 'zzz');
    expect(document.body.textContent).toContain('No projects found');
    expect(document.body.textContent).toContain('No projects match your search criteria');
    await click(byText('button', 'Clear Filters'));
    expect(cards()).toHaveLength(2);
  });

  it('filters by space', async () => {
    mount(<ProjectsOverview spaces={spaces} issues={[]} />);
    await choose(q<HTMLSelectElement>('select[aria-label="Filter by space"]'), '2');
    expect(cards()).toEqual(['Beta Project']);
  });

  it('hands the project to the outer handler when there is one', async () => {
    const onSelect = vi.fn();
    mount(<ProjectsOverview spaces={spaces} issues={[]} onSelectProject={onSelect} />);
    await click(q('h2 button'));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }));
  });

  it('shows the detail view of a project when there is no outer handler', async () => {
    mount(<ProjectsOverview spaces={spaces} issues={[]} />);
    await click(q('h2 button'));
    expect(q('h1')?.textContent).not.toBe('Projects');
    expect(document.body.textContent).toContain('Alpha Project');
  });

  it('shows the settings, technical details and tickets tabs of the open project', async () => {
    mount(<ProjectsOverview spaces={spaces} issues={[]} />);
    await click(q('h2 button'));
    await click(byText('button', /^Settings/));
    expect(document.body.textContent).toContain('Workflow States');
    expect(document.body.textContent).toContain('Custom Fields');
    expect(document.body.textContent).toContain('Danger Zone');
    await click(byText('button', 'Add Custom Field'));
    expect(q('#settings-tab-field-name')).not.toBeNull();
    await click(byText('button', 'Cancel'));
    expect(q('#settings-tab-field-name')).toBeNull();
    await click(byText('button', /^Technical Details/));
    expect(document.body.textContent).toContain('Technical Details & Environments');
    expect(document.body.textContent).toContain('Environments (Tags)');
    await click(byText('button', /^Tickets/));
    expect(document.body.textContent).toContain('No tickets found');
    expect(qa('th').map(t => t.textContent)).toContain('Assignee');
  });

  it('opens the Create Project dialog', async () => {
    mount(<ProjectsOverview spaces={spaces} issues={[]} />);
    await click(byText('button', 'Create Project'));
    expect(document.body.textContent).toContain('Lira Project Architecture');
  });
});
