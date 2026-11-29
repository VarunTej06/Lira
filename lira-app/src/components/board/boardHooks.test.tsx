import { act, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, mount } from '../../test/render';
import { hookResult } from './hookProbe';
import { makeIssue, makeSpace } from '../../test/factories';
import { appStorage } from '../../utils/appStorage';
import { useColumnWipLimit } from './useColumnWipLimit';
import { useCardMenus } from './useCardMenus';
import { useFormBuilder } from './forms/useFormBuilder';
import { useGroupBy, useShareExport } from './actionbar/useActionBarParts';
import { useCreateSpaceForm } from './useCreateSpaceForm';

const h = vi.hoisted(() => ({ download: vi.fn(), createSpace: vi.fn(), updateSpace: vi.fn() }));
vi.mock('../../utils/download', () => ({ downloadFile: h.download }));
vi.mock('../../hooks/useSpaces', () => ({ createSpace: h.createSpace, updateSpace: h.updateSpace }));

beforeEach(() => vi.clearAllMocks());
afterEach(() => { cleanup(); appStorage.remove('lira_wip_limits'); vi.useRealTimers(); });

/** Shows the two refs of useCardMenus on real elements, one inside the first menu and one outside. */
function MenuHarness({ onMenus }: { onMenus: (menus: ReturnType<typeof useCardMenus>) => void }) {
  const menus = useCardMenus();
  const { menu } = menus;
  useEffect(() => onMenus(menus));
  return <div><div ref={menu} id="inside" /><span id="outside" /></div>;
}

describe('useColumnWipLimit', () => {
  it('reads the limit by id, title or lower-case id, and follows changes', () => {
    appStorage.set('lira_wip_limits', '{"todo":4}');
    const r = hookResult(() => useColumnWipLimit('todo', 'To Do'));
    expect(r.current).toBe(4);
    act(() => { appStorage.set('lira_wip_limits', '{"To Do":7}'); window.dispatchEvent(new Event('lira_wip_limits_changed')); });
    expect(r.current).toBe(7);
    act(() => { appStorage.set('lira_wip_limits', 'true'); window.dispatchEvent(new Event('lira_wip_limits_changed')); });
    expect(r.current).toBeUndefined();
  });
});

describe('useCardMenus', () => {
  it('closes an open menu on a click outside it, and keeps it for a click inside', () => {
    const result = { current: undefined as unknown as ReturnType<typeof useCardMenus> };
    mount(<MenuHarness onMenus={menus => { result.current = menus; }} />);
    act(() => result.current.setMenuOpen(true));
    act(() => { document.getElementById('inside')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
    expect(result.current.menuOpen).toBe(true);
    act(() => { document.getElementById('outside')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
    expect(result.current.menuOpen).toBe(false);
  });
});

describe('useFormBuilder', () => {
  it('refuses an empty field name, then adds and removes fields and resets', () => {
    const r = hookResult(useFormBuilder);
    act(() => r.current.handleAddField());
    expect(r.current.builderError).toBe('Field name cannot be empty.');
    act(() => { r.current.setFieldName('  Colour '); r.current.setFieldType('select'); r.current.setFieldOptions('Red, ,Blue'); });
    act(() => r.current.handleAddField());
    expect(r.current.builderError).toBeNull();
    expect(r.current.fields).toHaveLength(1);
    expect(r.current.fields[0]).toMatchObject({ name: 'Colour', type: 'select', options: ['Red', 'Blue'] });
    expect(r.current.fieldName).toBe('');
    act(() => r.current.handleRemoveField(r.current.fields[0].id));
    expect(r.current.fields).toHaveLength(0);
    act(() => { r.current.setFormTitle('T'); r.current.setBuilderError('x'); });
    act(() => r.current.resetBuilder());
    expect(r.current.formTitle).toBe('');
    expect(r.current.builderError).toBeNull();
  });
});

describe('useGroupBy', () => {
  it('starts on Status; choosing another closes the menu, labels it and tells the board', () => {
    const onGroupChange = vi.fn();
    const r = hookResult(() => useGroupBy(onGroupChange));
    expect(r.current.currentGroupLabel).toBe('Status');
    act(() => r.current.setShowGroup(true));
    act(() => r.current.handleGroupChange('assignee'));
    expect(r.current.showGroup).toBe(false);
    expect(r.current.currentGroupLabel).toBe('Assignee');
    expect(onGroupChange).toHaveBeenCalledWith('assignee');
  });
});

describe('useShareExport', () => {
  it('exports the tickets under the space name and shows a short confirmation', () => {
    vi.useFakeTimers();
    const issues = [makeIssue({ title: 'Say "hi"' })];
    const r = hookResult(() => useShareExport(makeSpace({ name: 'Alpha' }), issues));
    act(() => r.current.handleExportCSV());
    expect(h.download).toHaveBeenCalledWith(expect.stringContaining('"Say ""hi"""'), 'Alpha-export.csv', 'text/csv');
    expect(r.current.exportToast).toBe('CSV exported!');
    act(() => { vi.advanceTimersByTime(2000); });
    expect(r.current.exportToast).toBeNull();
    act(() => r.current.exportViewJSON());
    expect(h.download).toHaveBeenLastCalledWith(expect.any(String), 'Alpha-view.json', 'application/json');
    expect(r.current.exportToast).toBeNull();
  });
});

describe('useCreateSpaceForm', () => {
  const options = (over: Record<string, unknown> = {}) => ({ isOpen: true, onClose: vi.fn(), onCreated: vi.fn(), ...over });

  it('derives the key from the name until the key is typed over', () => {
    const r = hookResult(() => useCreateSpaceForm(options()));
    act(() => r.current.handleNameChange('Python mastery'));
    expect(r.current.key).toBe('PM');
    act(() => r.current.setKey('PYX'));
    expect(r.current.key).toBe('PYX');
  });

  it('asks for a name and a key, then creates the space with trimmed fields', async () => {
    h.createSpace.mockResolvedValue(5);
    const o = options();
    const r = hookResult(() => useCreateSpaceForm(o));
    const submit = () => act(async () => { await r.current.handleSubmit({ preventDefault: vi.fn() } as never); });
    await submit();
    expect(r.current.error).toBe('Name is required');
    act(() => r.current.setKey('k'));
    act(() => r.current.handleNameChange('  Lira  '));
    act(() => r.current.setKey(''));
    await submit();
    expect(r.current.error).toBe('Key is required');
    act(() => r.current.setKey('li'));
    await submit();
    expect(h.createSpace).toHaveBeenCalledWith(expect.objectContaining({ name: 'Lira', key: 'LI' }));
    expect(o.onCreated).toHaveBeenCalledWith(5);
    expect(o.onClose).toHaveBeenCalled();
  });

  it('shows a failure message when saving throws', async () => {
    h.createSpace.mockRejectedValue(new Error('boom'));
    const r = hookResult(() => useCreateSpaceForm(options()));
    act(() => r.current.handleNameChange('Lira'));
    await act(async () => { await r.current.handleSubmit({ preventDefault: vi.fn() } as never); });
    expect(r.current.error).toBe('Failed to create space.');
    expect(r.current.loading).toBe(false);
  });
});
