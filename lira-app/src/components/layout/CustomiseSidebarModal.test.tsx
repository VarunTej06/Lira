import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, q, qa } from '../../test/render';
import { must } from '../../utils/must';
import { CustomiseSidebarModal } from './CustomiseSidebarModal';

afterEach(cleanup);

const show = () => mount(<CustomiseSidebarModal isOpen onClose={vi.fn()} onSave={vi.fn()} />);
const labels = () => qa('li').map(li => li.textContent?.trim() ?? '');

describe('CustomiseSidebarModal', () => {
  it('lists the items as a list, each movable one with a grip that is a draggable button naming its item', () => {
    show();
    expect(qa('ul li').length).toBeGreaterThan(3);
    const grips = qa<HTMLButtonElement>('button[aria-label^="Drag to reorder"]');
    expect(grips.length).toBeGreaterThan(0);
    expect(grips.every(g => g.getAttribute('draggable') === 'true')).toBe(true);
  });

  it('reorders by dragging a grip over another row', async () => {
    show();
    const grip = must(qa<HTMLButtonElement>('button[aria-label^="Drag to reorder"]')[1]);
    const name = must(grip.getAttribute('aria-label')).replace('Drag to reorder ', '');
    const before = labels().findIndex(l => l.includes(name));
    const target = must(qa('li')[before - 1]);
    await act(async () => { grip.dispatchEvent(new Event('dragstart', { bubbles: true })); });
    await act(async () => { target.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true })); });
    await act(async () => { grip.dispatchEvent(new Event('dragend', { bubbles: true })); });
    expect(labels().findIndex(l => l.includes(name))).toBe(before - 1);
  });

  it('opens a row menu, keeps it open for clicks inside, and closes it on a click elsewhere', async () => {
    show();
    await click(must(q('button[title="More options"]')));
    const menu = must(q('[role="menu"]'));
    await act(async () => { menu.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
    expect(q('[role="menu"]')).not.toBeNull();
    await act(async () => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
    expect(q('[role="menu"]')).toBeNull();
  });
});

describe('CustomiseSidebarModal when nothing should change', () => {
  beforeEach(() => localStorage.clear());

  it('Cancel after a reorder closes without saving anything', async () => {
    const onClose = vi.fn();
    const onSave = vi.fn();
    mount(<CustomiseSidebarModal isOpen onClose={onClose} onSave={onSave} />);
    const grip = must(qa<HTMLButtonElement>('button[aria-label^="Drag to reorder"]')[1]);
    await act(async () => { grip.dispatchEvent(new Event('dragstart', { bubbles: true })); });
    await act(async () => { must(qa('li')[0]).dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true })); });
    await click(byText('button', 'Cancel'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
    expect(localStorage.getItem('lira_sidebar_customization')).toBeNull();
  });

  it('Save with the layout untouched just closes: nothing is stored and the saved toast stays quiet', async () => {
    const onClose = vi.fn();
    const onSave = vi.fn();
    mount(<CustomiseSidebarModal isOpen onClose={onClose} onSave={onSave} />);
    await click(byText('button', 'Save changes'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
    expect(localStorage.getItem('lira_sidebar_customization')).toBeNull();
  });

  it('shows the default layout when the stored layout is damaged', () => {
    const intact = (() => { show(); const l = labels(); cleanup(); return l; })();
    localStorage.setItem('lira_sidebar_customization', '{not json');
    show();
    expect(labels()).toEqual(intact);
  });
});
