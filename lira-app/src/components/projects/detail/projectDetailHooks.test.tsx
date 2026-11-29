import 'fake-indexeddb/auto';
import { act } from 'react';
import type { FormEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dlg = vi.hoisted(() => ({ confirm: vi.fn(async () => true) }));
vi.mock('../../common/dialogStore', () => ({ confirmDialog: dlg.confirm }));

import { useProjectSettings } from './useProjectSettings';
import { useTechnicalForm } from './useTechnicalForm';
import { BoardFilterBar } from './BoardTab';
import { getPriorityBadge, getStatusBadgeClass } from './badges';
import { DEFAULT_CUSTOM_FIELDS, DEFAULT_WORKFLOW_STATES } from './types';
import type { DetailCtx } from './detailContext';
import type { Project } from '../../../types/project';
import { appStorage } from '../../../utils/appStorage';
import { choose, cleanup, click, mount, q, typeInto } from '../../../test/render';
import { hookResult } from '../../board/hookProbe';
import { must } from '../../../utils/must';

beforeEach(() => { localStorage.clear(); dlg.confirm.mockReset(); dlg.confirm.mockResolvedValue(true); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

const project = (over: Partial<Project> = {}): Project => ({ id: 'p1', name: 'Alpha', key: 'ALP', description: 'about', lead: 'Ann', spaceId: 1, repoUrl: 'https://git.example/alpha', environments: ['Dev'], createdAt: '2026-11-01T00:00:00.000Z', ...over });
const submit = { preventDefault: () => {} } as FormEvent;

describe('useProjectSettings', () => {
  const setup = (onDelete?: (id: string) => void, p = project()) => hookResult(() => useProjectSettings(p, onDelete));

  it('starts with the default workflow states and custom fields', () => {
    const h = setup();
    expect(h.current.workflowStates).toEqual(DEFAULT_WORKFLOW_STATES);
    expect(h.current.customFields).toEqual(DEFAULT_CUSTOM_FIELDS);
  });

  it('starts from what was saved for this project only', () => {
    appStorage.set('lira_project_settings_p1', JSON.stringify({ workflowStates: [{ id: 'x', key: 'x', label: 'Mine', category: 'To Do', color: 'c' }] }));
    const h = setup();
    expect(h.current.workflowStates.map(s => s.label)).toEqual(['Mine']);
    expect(h.current.customFields).toEqual(DEFAULT_CUSTOM_FIELDS);
  });

  it('falls back to the defaults when the saved settings are unreadable or empty', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    appStorage.set('lira_project_settings_p1', '{broken');
    expect(setup().current.workflowStates).toEqual(DEFAULT_WORKFLOW_STATES);
    cleanup();
    appStorage.set('lira_project_settings_p1', JSON.stringify({ workflowStates: [] }));
    expect(setup().current.workflowStates).toEqual(DEFAULT_WORKFLOW_STATES);
  });

  it('renames a workflow state', async () => {
    const h = setup();
    await act(async () => { h.current.handleRenameState('done', 'Shipped'); });
    expect(h.current.workflowStates.find(s => s.id === 'done')?.label).toBe('Shipped');
    expect(h.current.workflowStates.find(s => s.id === 'todo')?.label).toBe('To Do');
  });

  it('adds a custom field with a default description, and closes the dialog', async () => {
    const h = setup();
    await act(async () => { h.current.setShowAddFieldModal(true); h.current.setNewFieldName('  Risk '); h.current.setNewFieldType('Dropdown'); });
    await act(async () => { h.current.handleAddCustomField(submit); });
    const added = must(h.current.customFields.at(-1));
    expect(added).toMatchObject({ name: 'Risk', type: 'Dropdown', description: 'Configured field for Alpha' });
    expect(h.current.newFieldName).toBe('');
    expect(h.current.showAddFieldModal).toBe(false);
  });

  it('does not add a field with a blank name', async () => {
    const h = setup();
    await act(async () => { h.current.setNewFieldName('   '); });
    await act(async () => { h.current.handleAddCustomField(submit); });
    expect(h.current.customFields).toHaveLength(DEFAULT_CUSTOM_FIELDS.length);
  });

  it('removes a custom field', async () => {
    const h = setup();
    await act(async () => { h.current.handleRemoveCustomField('cf-1'); });
    expect(h.current.customFields.some(f => f.id === 'cf-1')).toBe(false);
  });

  it('saves the settings for this project, shows the toast for two seconds', async () => {
    vi.useFakeTimers();
    const h = setup();
    await act(async () => { h.current.handleRenameState('done', 'Shipped'); });
    await act(async () => { h.current.handleSaveSettings(submit); });
    const saved = JSON.parse(must(appStorage.get('lira_project_settings_p1')));
    expect(saved.workflowStates.find((s: { id: string }) => s.id === 'done').label).toBe('Shipped');
    expect(h.current.settingsSavedToast).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    expect(h.current.settingsSavedToast).toBe(false);
  });

  it('does not show the toast when saving fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const h = setup();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    await act(async () => { h.current.handleSaveSettings(submit); });
    expect(h.current.settingsSavedToast).toBe(false);
  });

  it('deletes the project only after the person confirms', async () => {
    const onDelete = vi.fn();
    const h = setup(onDelete);
    dlg.confirm.mockResolvedValueOnce(false);
    await act(async () => { await h.current.handleDeleteProject(); });
    expect(onDelete).not.toHaveBeenCalled();
    await act(async () => { await h.current.handleDeleteProject(); });
    expect(onDelete).toHaveBeenCalledWith('p1');
  });

  it('confirming a delete with no handler does nothing', async () => {
    const h = setup();
    await act(async () => { await h.current.handleDeleteProject(); });
    expect(dlg.confirm).toHaveBeenCalledTimes(1);
  });
});

describe('useTechnicalForm', () => {
  const setup = (p: Project, onUpdate?: (u: Project) => void) => hookResult(() => useTechnicalForm(p, onUpdate));

  it('shows the project details, with the default environments when it has none', () => {
    const h = setup(project({ environments: [] }));
    expect(h.current.repoUrl).toBe('https://git.example/alpha');
    expect(h.current.lead).toBe('Ann');
    expect(h.current.environments).toEqual(['Development', 'Staging', 'Production']);
  });

  it('falls back to a lead name and empty fields when the project has none', () => {
    const h = setup(project({ lead: '', repoUrl: undefined, description: '' }));
    expect(h.current.lead).toBe('Varun Tej');
    expect(h.current.repoUrl).toBe('');
  });

  it('adds an environment once, ignores a blank one and removes one', async () => {
    const h = setup(project());
    await act(async () => { h.current.setNewEnvInput(' QA '); });
    await act(async () => { h.current.handleAddEnv(submit); });
    expect(h.current.environments).toEqual(['Dev', 'QA']);
    expect(h.current.newEnvInput).toBe('');
    await act(async () => { h.current.setNewEnvInput('QA'); });
    await act(async () => { h.current.handleAddEnv(submit); });
    expect(h.current.environments).toEqual(['Dev', 'QA']);
    await act(async () => { h.current.setNewEnvInput('   '); });
    await act(async () => { h.current.handleAddEnv(submit); });
    expect(h.current.environments).toEqual(['Dev', 'QA']);
    await act(async () => { h.current.handleRemoveEnv('Dev'); });
    expect(h.current.environments).toEqual(['QA']);
  });

  it('saves trimmed details into the project list and tells the parent', async () => {
    vi.useFakeTimers();
    appStorage.set('lira_projects', JSON.stringify([project(), project({ id: 'p2', name: 'Other' })]));
    const onUpdate = vi.fn();
    const h = setup(project(), onUpdate);
    await act(async () => { h.current.setRepoUrl(' https://git.example/new '); h.current.setDescription(' newer '); h.current.setLead('   '); });
    await act(async () => { h.current.handleSaveTechnicalDetails(submit); });
    const updated = onUpdate.mock.calls[0][0] as Project;
    expect(updated).toMatchObject({ repoUrl: 'https://git.example/new', description: 'newer', environments: ['Dev'] });
    expect(updated.lead).not.toBe('');
    const list = JSON.parse(must(appStorage.get('lira_projects'))) as Project[];
    expect(list.find(p => p.id === 'p1')?.repoUrl).toBe('https://git.example/new');
    expect(list.find(p => p.id === 'p2')?.name).toBe('Other');
    expect(h.current.techSavedToast).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    expect(h.current.techSavedToast).toBe(false);
  });

  it('still tells the parent when there is no saved list, and survives an unreadable one', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onUpdate = vi.fn();
    const h = setup(project(), onUpdate);
    await act(async () => { h.current.handleSaveTechnicalDetails(submit); });
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(appStorage.get('lira_projects')).toBeNull();
    appStorage.set('lira_projects', '{broken');
    await act(async () => { h.current.handleSaveTechnicalDetails(submit); });
    expect(onUpdate).toHaveBeenCalledTimes(2);
  });

  it('restarts the form when another project is shown', () => {
    const first = project();
    const second = project({ id: 'p2', repoUrl: 'https://git.example/two', environments: ['Prod'] });
    const sink = { p: first };
    const h = hookResult(() => useTechnicalForm(sink.p));
    expect(h.current.repoUrl).toBe('https://git.example/alpha');
    cleanup();
    sink.p = second;
    const h2 = hookResult(() => useTechnicalForm(sink.p));
    expect(h2.current.repoUrl).toBe('https://git.example/two');
    expect(h2.current.environments).toEqual(['Prod']);
  });
});

describe('badges', () => {
  it('colours each status, and an unknown one grey', () => {
    expect(getStatusBadgeClass('Done')).toContain('emerald');
    expect(getStatusBadgeClass('inprogress')).toContain('amber');
    expect(getStatusBadgeClass('todo')).toContain('blue');
    expect(getStatusBadgeClass('mystery')).toContain('slate');
  });

  it('shows a known priority as a label and an unknown one as plain text', () => {
    mount(<div data-testid="a">{getPriorityBadge('High')}</div>);
    mount(<div data-testid="b">{getPriorityBadge('urgent-ish')}</div>);
    expect(must(q('[data-testid=a]')).textContent?.toLowerCase()).toContain('high');
    expect(must(q('[data-testid=b] span')).textContent).toBe('urgent-ish');
  });
});

describe('BoardFilterBar', () => {
  const show = (over: Partial<DetailCtx> = {}) => {
    const h = { setBoardSearchQuery: vi.fn(), setFilterAssignee: vi.fn(), setBoardPriorityFilter: vi.fn() };
    mount(<BoardFilterBar project={project()} stats={{ done: 3, total: 4, percent: 75 } as DetailCtx['stats']} boardSearchQuery="" filterAssignee={false} boardPriorityFilter="" {...h} {...over as object} />);
    return h;
  };

  it('shows the progress of the project', () => {
    show();
    expect(document.body.textContent).toContain('3/4');
    expect(document.body.textContent).toContain('75%');
  });

  it('passes on the search, the assignee toggle and the priority choice', async () => {
    const h = show();
    await typeInto(q<HTMLInputElement>('input[type=text]'), 'bug');
    expect(h.setBoardSearchQuery).toHaveBeenCalledWith('bug');
    await click(q('button'));
    expect(h.setFilterAssignee).toHaveBeenCalledTimes(1);
    const toggle = h.setFilterAssignee.mock.calls[0][0] as (v: boolean) => boolean;
    expect(toggle(false)).toBe(true);
    await choose(q<HTMLSelectElement>('select'), 'high');
    expect(h.setBoardPriorityFilter).toHaveBeenCalledWith('high');
  });
});
