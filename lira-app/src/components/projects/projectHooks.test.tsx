import 'fake-indexeddb/auto';
import { act } from 'react';
import type { FormEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sp = vi.hoisted(() => ({ create: vi.fn(async () => 42) }));
vi.mock('../../hooks/useSpaces', () => ({ createSpace: sp.create }));

import { useCreateProject } from './useCreateProject';
import { useProjectList } from './useProjectList';
import type { Project } from '../../types/project';
import { makeSpace } from '../../test/factories';
import { cleanup, wait } from '../../test/render';
import { hookResult } from '../board/hookProbe';
import { readProjects } from '../../hooks/useProjects';
import { appStorage } from '../../utils/appStorage';
import { must } from '../../utils/must';

beforeEach(() => { localStorage.clear(); sp.create.mockClear(); sp.create.mockResolvedValue(42); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const spaces = [makeSpace({ id: 7, key: 'AAA', name: 'Alpha' }), makeSpace({ id: 8, key: 'BBB', name: 'Beta' })];
const submit = { preventDefault: () => {} } as FormEvent;

const project = (over: Partial<Project> = {}): Project => ({
  id: 'p1', name: 'Alpha plan', key: 'ALP', description: 'first', lead: 'Ann', spaceId: 7, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z', ...over,
});

describe('useCreateProject', () => {
  const setup = () => {
    const onClose = vi.fn(), onCreated = vi.fn();
    const h = hookResult(() => useCreateProject(spaces, onClose, onCreated));
    return { h, onClose, onCreated };
  };

  it('suggests a key from the name until the person types their own', async () => {
    const { h } = setup();
    await act(async () => { h.current.changeName('Cloud Platform Team'); });
    expect(h.current.projectKey).toBe('CPT');
    await act(async () => { h.current.changeKey('ab-c1234567'); });
    expect(h.current.projectKey).toBe('ABC123');
    await act(async () => { h.current.changeName('Something Else'); });
    expect(h.current.projectKey).toBe('ABC123');
  });

  it('refuses a missing name or a missing key and saves nothing', async () => {
    const { h, onCreated } = setup();
    await act(async () => { await h.current.handleSubmit(submit); });
    expect(h.current.error).toBe('Project name is required');
    await act(async () => { h.current.changeName('!!!'); });
    await act(async () => { await h.current.handleSubmit(submit); });
    expect(h.current.error).toBe('Project key is required');
    expect(onCreated).not.toHaveBeenCalled();
    expect(appStorage.get('lira_projects')).toBeNull();
  });

  it('creates a project in an existing space and puts it first in the saved list', async () => {
    appStorage.set('lira_projects', JSON.stringify([project({ id: 'old' })]));
    const { h, onCreated } = setup();
    await act(async () => { h.current.changeName('Roadmap tool'); h.current.setLead('  Bob '); h.current.setDescription(' about '); });
    await act(async () => { await h.current.handleSubmit(submit); });
    const made = onCreated.mock.calls[0][0] as Project;
    expect(made).toMatchObject({ name: 'Roadmap tool', key: 'RT', lead: 'Bob', description: 'about', spaceId: 7 });
    expect(made.environments).toEqual(['Development', 'Staging', 'Production']);
    expect(readProjects().map(p => p.id)).toEqual([made.id, 'old']);
    expect(sp.create).not.toHaveBeenCalled();
    expect(h.current.savedToast).toBe(true);
    expect(h.current.loading).toBe(false);
  });

  it('creates its own space when asked, keyed like the project', async () => {
    const { h, onCreated } = setup();
    await act(async () => { h.current.changeName('Brand new'); h.current.setAssociationType('new'); h.current.setNewSpaceIcon('star'); });
    await act(async () => { await h.current.handleSubmit(submit); });
    expect(sp.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Brand new', key: 'BN', icon: 'star', description: 'Dedicated space for project Brand new' }));
    expect((onCreated.mock.calls[0][0] as Project).spaceId).toBe(42);
  });

  it('shows an error and keeps the form when the space cannot be created', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    sp.create.mockRejectedValue(new Error('db down'));
    const { h, onCreated } = setup();
    await act(async () => { h.current.changeName('Brand new'); h.current.setAssociationType('new'); });
    await act(async () => { await h.current.handleSubmit(submit); });
    expect(h.current.error).toContain('Failed to create project');
    expect(h.current.loading).toBe(false);
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('closing clears the form and tells the dialog to close', async () => {
    const { h, onClose } = setup();
    await act(async () => { h.current.changeName('Draft'); h.current.setAssociationType('new'); });
    await act(async () => { h.current.close(); });
    expect(h.current.name).toBe('');
    expect(h.current.projectKey).toBe('');
    expect(h.current.associationType).toBe('existing');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows the thank-you for two seconds and then closes', async () => {
    vi.useFakeTimers();
    const { h, onClose } = setup();
    await act(async () => { h.current.changeName('Timed'); });
    await act(async () => { await h.current.handleSubmit(submit); });
    expect(h.current.savedToast).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    expect(h.current.savedToast).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('treats an unreadable saved list as empty when saving', async () => {
    appStorage.set('lira_projects', '{not json');
    const { h, onCreated } = setup();
    await act(async () => { h.current.changeName('Fresh'); });
    await act(async () => { await h.current.handleSubmit(submit); });
    expect(readProjects()).toHaveLength(1);
    expect(onCreated).toHaveBeenCalledTimes(1);
  });
});

describe('useProjectList', () => {
  const stored = [project({ id: 'a', name: 'Zed', key: 'ZED', spaceId: 7, updatedAt: '2026-11-01T00:00:00.000Z' }), project({ id: 'b', name: 'Amy', key: 'AMY', spaceId: 8, updatedAt: '2026-11-05T00:00:00.000Z' })];
  const setup = (onSelect?: (p: Project) => void) => {
    appStorage.set('lira_projects', JSON.stringify(stored));
    return hookResult(() => useProjectList(spaces, onSelect));
  };

  it('starts with the saved projects, most recently touched first', () => {
    const h = setup();
    expect(h.current.filteredProjects.map(p => p.id)).toEqual(['b', 'a']);
  });

  it('seeds the sample projects the first time, and saves them', () => {
    const h = hookResult(() => useProjectList(spaces));
    expect(h.current.projects.length).toBeGreaterThan(0);
    expect(JSON.parse(must(appStorage.get('lira_projects')))).toHaveLength(h.current.projects.length);
  });

  it('falls back to the samples when the saved list is broken', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    appStorage.set('lira_projects', '{broken');
    const h = hookResult(() => useProjectList(spaces));
    expect(h.current.projects.length).toBeGreaterThan(0);
  });

  it('searches, filters by space and sorts', async () => {
    const h = setup();
    await act(async () => { h.current.setSearchQuery('zed'); });
    expect(h.current.filteredProjects.map(p => p.id)).toEqual(['a']);
    await act(async () => { h.current.setSearchQuery(''); h.current.setSelectedSpaceFilter('8'); });
    expect(h.current.filteredProjects.map(p => p.id)).toEqual(['b']);
    await act(async () => { h.current.setSelectedSpaceFilter('all'); h.current.setSortBy('name'); });
    expect(h.current.filteredProjects.map(p => p.name)).toEqual(['Amy', 'Zed']);
    await act(async () => { h.current.setSearchQuery('nothing matches this'); });
    expect(h.current.filteredProjects).toEqual([]);
  });

  it('opens a project inside the overview, or tells the parent when it has one', async () => {
    const h = setup();
    await act(async () => { h.current.handleSelectProject(stored[0]); });
    expect(h.current.internalSelectedProject?.id).toBe('a');
    cleanup();
    const onSelect = vi.fn();
    const h2 = setup(onSelect);
    await act(async () => { h2.current.handleSelectProject(stored[0]); });
    expect(onSelect).toHaveBeenCalledWith(stored[0]);
    expect(h2.current.internalSelectedProject).toBeNull();
  });

  it('adds a created project first, saves it and selects it', async () => {
    const h = setup();
    const fresh = project({ id: 'n', name: 'New one', key: 'NEW' });
    await act(async () => { h.current.handleProjectCreated(fresh); });
    expect(h.current.projects[0].id).toBe('n');
    expect(readProjects().map(p => p.id)).toEqual(['n', 'a', 'b']);
    expect(h.current.internalSelectedProject?.id).toBe('n');
  });

  it('does not list a project twice when it is created again', async () => {
    const h = setup();
    await act(async () => { h.current.handleProjectCreated(project({ id: 'a', name: 'Zed v2' })); });
    expect(h.current.projects.filter(p => p.id === 'a')).toHaveLength(1);
    expect(h.current.projects[0].name).toBe('Zed v2');
  });

  it('updates a project and keeps the open copy in step', async () => {
    const h = setup();
    await act(async () => { h.current.handleSelectProject(stored[0]); });
    await act(async () => { h.current.handleProjectUpdated({ ...stored[0], name: 'Renamed' }); });
    expect(h.current.projects.find(p => p.id === 'a')?.name).toBe('Renamed');
    expect(h.current.internalSelectedProject?.name).toBe('Renamed');
    expect(readProjects().find(p => p.id === 'a')?.name).toBe('Renamed');
  });

  it('updating another project leaves the open one alone', async () => {
    const h = setup();
    await act(async () => { h.current.handleSelectProject(stored[0]); });
    await act(async () => { h.current.handleProjectUpdated({ ...stored[1], name: 'Other' }); });
    expect(h.current.internalSelectedProject?.name).toBe('Zed');
  });

  it('deletes a project and closes it', async () => {
    const h = setup();
    await act(async () => { h.current.handleSelectProject(stored[0]); });
    await act(async () => { h.current.handleProjectDeleted('a'); });
    expect(h.current.projects.map(p => p.id)).toEqual(['b']);
    expect(h.current.internalSelectedProject).toBeNull();
    await act(async () => { await wait(0); });
    expect(readProjects().map(p => p.id)).toEqual(['b']);
  });
});
