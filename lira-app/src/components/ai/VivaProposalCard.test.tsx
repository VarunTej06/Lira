import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, q, qa } from '../../test/render';
import { VivaProposalCard } from './VivaProposalCard';
import type { Phase, Proposal } from './useVivaProposal';

const NOW = Date.parse('2026-12-12T10:00:00.000Z');
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] }); vi.setSystemTime(NOW); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const preview = (over: Partial<Proposal['preview']> = {}): Proposal['preview'] =>
  ({ id: 'p1', summary: ['Move PROJ-1 to Done', "Create task 'Fix' in PROJ"], changes: [], dropped: [], expiresAt: '2026-12-12T10:10:00.000Z', ...over });
const applied: Phase = { name: 'applied', undoId: 'u1', undoUntil: '2026-12-13T10:00:00.000Z', lines: ['Created PROJ-2', 'Updated PROJ-1'] };

function show(phase: Phase, over: Partial<Proposal['preview']> = {}) {
  const handlers = { onConfirm: vi.fn(), onCancel: vi.fn(), onUndo: vi.fn() };
  mount(<VivaProposalCard proposal={{ preview: preview(over), phase }} {...handlers} />);
  return handlers;
}
const buttons = () => qa<HTMLButtonElement>('button');

describe('the Viva proposal card', () => {
  it('is a labelled section listing each proposed change as a list item, with the time left', () => {
    show({ name: 'waiting' });
    expect(q('section')?.getAttribute('aria-label')).toBe('Viva proposal');
    expect(qa('li').map(li => li.textContent)).toEqual(['Move PROJ-1 to Done', "Create task 'Fix' in PROJ"]);
    expect(document.body.textContent).toContain('Ready to confirm for 10 minutes.');
  });

  it('keeps a hostile line as plain text', () => {
    show({ name: 'waiting' }, { summary: ['<img src=x onerror=alert(1)>'] });
    expect(q('img')).toBeNull();
    expect(q('li')?.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('confirms and cancels through its two buttons', async () => {
    const h = show({ name: 'waiting' });
    expect(buttons().map(b => b.textContent)).toEqual(['Confirm', 'Cancel']);
    await click(byText('button', 'Confirm'));
    await click(byText('button', 'Cancel'));
    expect([h.onConfirm.mock.calls.length, h.onCancel.mock.calls.length]).toEqual([1, 1]);
  });

  it('disables both buttons while the change is being applied', () => {
    show({ name: 'confirming' });
    expect(buttons().every(b => b.disabled)).toBe(true);
    expect(q('[role="status"]')?.textContent).toContain('Applying');
  });

  it('says how many changes were left out when Viva had no access to them', () => {
    show({ name: 'waiting' }, { dropped: [{ index: 1, reason: 'read_only' }] });
    expect(document.body.textContent).toContain('1 change was left out because Viva has no access to it.');
    cleanup();
    show({ name: 'waiting' }, { dropped: [{ index: 0, reason: 'a' }, { index: 1, reason: 'b' }] });
    expect(document.body.textContent).toContain('2 changes were left out because Viva has no access to them.');
  });

  it('shows the time running out: Confirm is disabled and the card says to ask again', () => {
    show({ name: 'waiting' }, { expiresAt: '2026-12-12T10:00:30.000Z' });
    expect(document.body.textContent).toContain('less than a minute');
    act(() => { vi.advanceTimersByTime(40000); });
    expect(byText<HTMLButtonElement>('button', 'Confirm')?.disabled).toBe(true);
    expect(q('[role="status"]')?.textContent).toBe('This preview ran out of time. Ask Viva again.');
  });

  it('shows what was done with an Undo button and how long it stays open', async () => {
    const h = show(applied);
    expect(qa('li').map(li => li.textContent)).toEqual(['Created PROJ-2', 'Updated PROJ-1']);
    expect(q('[role="status"]')?.textContent).toBe('Done.');
    expect(document.body.textContent).toContain('Undo stays open for 24 hours.');
    await click(byText('button', 'Undo'));
    expect(h.onUndo).toHaveBeenCalledTimes(1);
    expect(byText('button', 'Confirm')).toBeUndefined();
  });

  it('disables Undo while undoing and drops it once the undo window is over or was refused', () => {
    show({ ...applied, name: 'undoing' });
    expect(byText<HTMLButtonElement>('button', 'Undoing')?.disabled).toBe(true);
    cleanup();
    show({ ...applied, closed: true, note: 'This was already undone.' });
    expect(buttons()).toHaveLength(0);
    expect(q('[role="status"]')?.textContent).toBe('This was already undone.');
    cleanup();
    show({ ...applied, undoUntil: '2026-12-12T09:00:00.000Z' });
    expect(buttons()).toHaveLength(0);
  });

  it('shows the tickets put back or removed after an undo', () => {
    show({ name: 'undone', lines: ['Put back PROJ-1', 'Removed PROJ-2'] });
    expect(qa('li').map(li => li.textContent)).toEqual(['Put back PROJ-1', 'Removed PROJ-2']);
    expect(q('[role="status"]')?.textContent).toBe('Undone.');
    expect(buttons()).toHaveLength(0);
  });

  it('shows a cancelled or failed proposal with no buttons and the reason in the live region', () => {
    show({ name: 'cancelled' });
    expect(q('[role="status"]')?.textContent).toContain('Cancelled, nothing changed');
    expect(buttons()).toHaveLength(0);
    cleanup();
    show({ name: 'failed', message: 'A ticket changed since Viva proposed this, so nothing was changed. Ask again.' });
    expect(q('[role="status"]')?.textContent).toContain('A ticket changed');
    expect(q('[role="status"]')?.getAttribute('aria-live')).toBe('polite');
    expect(buttons()).toHaveLength(0);
  });

  it('keeps Confirm open and shows the note after a failure that can be tried again', () => {
    show({ name: 'waiting', note: 'Could not reach the server. Check your connection and try again.' });
    expect(q('[role="status"]')?.textContent).toContain('Could not reach the server');
    expect(byText<HTMLButtonElement>('button', 'Confirm')?.disabled).toBe(false);
  });
});
