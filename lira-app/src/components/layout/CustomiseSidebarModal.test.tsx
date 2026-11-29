import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, click, mount, q, qa } from '../../test/render';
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
