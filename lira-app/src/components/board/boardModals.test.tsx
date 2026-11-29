import { afterEach, describe, expect, it, vi } from 'vitest';
import { byText, click, cleanup, mount, q, qa, typeInto } from '../../test/render';
import { makeIssue, makeSpace } from '../../test/factories';
import { appStorage } from '../../utils/appStorage';
import { AttachmentsModal } from './AttachmentsModal';
import { CreateSpaceModal } from './CreateSpaceModal';
import { FormsModal } from './FormsModal';
import { BoardSettingsModal } from './modals/BoardSettingsModal';
import { BulkActionsModal } from './modals/BulkActionsModal';
import { WIPLimitsModal } from './modals/WIPLimitsModal';

const KEYS = ['lira_attachments_1', 'lira_forms_1', 'lira_wip_limits', 'lira_wip_config', 'lira_board_settings', 'lira_board_settings_1'];
afterEach(() => { cleanup(); for (const k of KEYS) appStorage.remove(k); });
const noop = () => undefined;
const space = makeSpace({ id: 1, name: 'Alpha' });

describe('Attachments modal', () => {
  it('lists the sample files the first time and the saved list after', () => {
    const a = mount(<AttachmentsModal isOpen onClose={noop} space={space} />);
    expect(document.body.textContent).toContain('architecture_diagram_v2.png');
    expect(document.body.textContent).toContain('Files (2)');
    a.unmount();
    appStorage.set('lira_attachments_1', JSON.stringify([{ id: 'x', name: 'notes.txt', size: 12, type: 'text/plain', uploadedAt: '2026-11-01T10:00:00.000Z' }]));
    mount(<AttachmentsModal isOpen onClose={noop} space={space} />);
    expect(document.body.textContent).toContain('notes.txt');
    expect(document.body.textContent).toContain('Files (1)');
    expect(q('[data-drop-zone]')).not.toBeNull();
  });

  it('removes a file and saves the shorter list', async () => {
    mount(<AttachmentsModal isOpen onClose={noop} space={space} />);
    await click(qa<HTMLButtonElement>('button[title="Delete attachment"]')[0]);
    expect(document.body.textContent).toContain('Files (1)');
    expect(JSON.parse(appStorage.get('lira_attachments_1') ?? '[]')).toHaveLength(1);
  });
});

describe('Forms modal', () => {
  it('shows the saved forms, then the builder, which refuses an empty title and adds a field', async () => {
    mount(<FormsModal isOpen onClose={noop} space={space} />);
    expect(document.body.textContent).toContain('Customer Bug Report');
    await click(byText('button', /New Form/));
    await click(byText('button', /Save Form/));
    expect(document.body.textContent).toContain('Please provide a form title.');
    await typeInto(q('#form-builder-field-name'), 'Colour');
    await click(byText('button', /Add Field$/));
    expect(document.body.textContent).toContain('Form Schema Fields (1)');
  });

  it('saves a built form to the top of the list', async () => {
    mount(<FormsModal isOpen onClose={noop} space={space} />);
    await click(byText('button', /New Form/));
    await typeInto(q('#form-builder-form-title'), 'Intake');
    await typeInto(q('#form-builder-field-name'), 'Colour');
    await click(byText('button', /Add Field$/));
    await click(byText('button', /Save Form/));
    expect(document.body.textContent).toContain('Intake');
    expect(JSON.parse(appStorage.get('lira_forms_1') ?? '[]')[0].title).toBe('Intake');
  });
});

describe('Create space modal', () => {
  it('suggests the key from the name and asks for a name first', async () => {
    mount(<CreateSpaceModal isOpen onClose={noop} onCreated={noop} />);
    await click(byText('button', 'Create Space'));
    expect(document.body.textContent).toContain('Name is required');
    await typeInto(q('#create-space-modal-name'), 'Python mastery course');
    expect((q('#create-space-modal-key') as HTMLInputElement).value).toBe('PMC');
    expect(document.body.textContent).toContain('PMC-1, PMC-2...');
  });

  it('starts from the space being edited', () => {
    mount(<CreateSpaceModal isOpen onClose={noop} onCreated={noop} editingSpace={makeSpace({ name: 'Edit me', key: 'EM', description: 'd' })} />);
    expect((q('#create-space-modal-name') as HTMLInputElement).value).toBe('Edit me');
    expect(byText('button', 'Save Changes')).toBeTruthy();
  });
});

describe('WIP limits modal', () => {
  it('saves the limits only once the switch is on, and shows them next time', async () => {
    const onConfigSaved = vi.fn();
    mount(<WIPLimitsModal isOpen onClose={noop} space={space} onConfigSaved={onConfigSaved} />);
    await click(q('button.relative'));
    await click(byText('button', 'Save WIP Limits'));
    expect(appStorage.get('lira_wip_limits')).toBe('{"backlog":0,"todo":5,"inprogress":3,"done":0}');
    expect(onConfigSaved).toHaveBeenCalledWith(expect.objectContaining({ enabled: true }));
    cleanup();
    mount(<WIPLimitsModal isOpen onClose={noop} space={undefined} />);
    expect(qa<HTMLInputElement>('input[type="number"]').map(i => i.value)).toEqual(['5', '3', '0', '0']);
  });
});

describe('Board settings modal', () => {
  it('saves a changed density and badge choice for the space', async () => {
    mount(<BoardSettingsModal isOpen onClose={noop} space={space} />);
    await click(byText('button', /Compact/));
    await click(qa('input[type="checkbox"]')[1]);
    await click(byText('button', 'Save Changes'));
    expect(JSON.parse(appStorage.get('lira_board_settings_1') ?? '{}')).toMatchObject({ density: 'compact', showEpicBadge: false, showStoryPoints: true });
  });
});

describe('Bulk actions modal', () => {
  it('counts the selection and flips between Select all and Deselect all', async () => {
    const issues = [makeIssue({ id: 1, key: 'A-1', title: 'One' }), makeIssue({ id: 2, key: 'A-2', title: 'Two', status: 'done' })];
    mount(<BulkActionsModal isOpen onClose={noop} space={space} issues={issues} />);
    expect(document.body.textContent).toContain('Selected: 0 of 2');
    await click(byText('button', 'Select all'));
    expect(document.body.textContent).toContain('Selected: 2 of 2');
    expect(document.body.textContent).toContain('Delete Selected (2)');
    await click(byText('button', 'Deselect all'));
    expect(document.body.textContent).toContain('Selected: 0 of 2');
  });
});
