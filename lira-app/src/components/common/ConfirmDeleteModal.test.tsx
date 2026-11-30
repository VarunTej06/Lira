import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { byText, cleanup, click, mount, q, wait } from '../../test/render';
import { act } from 'react';

afterEach(cleanup);

const props = { isOpen: true, onClose: () => {}, onConfirm: () => {}, issueKey: 'LIRA-7' };

describe('ConfirmDeleteModal', () => {
  it('edge case: renders nothing while closed', () => {
    mount(<ConfirmDeleteModal {...props} isOpen={false} />);
    expect(q('[role=dialog]')).toBeNull();
  });

  it('names the ticket and its title and says it cannot be undone', () => {
    mount(<ConfirmDeleteModal {...props} issueTitle="Fix the login" />);
    expect(q('#confirm-delete-title')?.textContent).toBe('Delete LIRA-7?');
    expect(q('[role=dialog]')?.textContent).toContain('LIRA-7:Fix the login');
    expect(q('[role=dialog]')?.textContent).toContain('cannot be undone');
    expect(q('[role=dialog]')?.textContent).not.toContain('Permanent hierarchy deletion');
  });

  it('warns about child tickets, with the right plural, and about an epic', () => {
    const one = mount(<ConfirmDeleteModal {...props} childCount={1} />);
    expect(q('[role=dialog]')?.textContent).toContain('contains 1 child issue. Deleting');
    one.rerender(<ConfirmDeleteModal {...props} childCount={3} />);
    expect(q('[role=dialog]')?.textContent).toContain('contains 3 child issues.');
    one.rerender(<ConfirmDeleteModal {...props} isEpic />);
    expect(q('[role=dialog]')?.textContent).toContain('Deleting this Epic will also remove all connected child issues.');
  });

  it('closes on Cancel and on Escape', async () => {
    const onClose = vi.fn();
    mount(<ConfirmDeleteModal {...props} onClose={onClose} />);
    await click(byText('button', 'Cancel'));
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(0); });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('edge case: Escape does nothing while the dialog is closed', async () => {
    const onClose = vi.fn();
    mount(<ConfirmDeleteModal {...props} isOpen={false} onClose={onClose} />);
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(0); });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows Deleting... and locks the buttons until the delete finishes', async () => {
    let finish: () => void = () => {};
    const onConfirm = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const onClose = vi.fn();
    mount(<ConfirmDeleteModal {...props} onConfirm={onConfirm} onClose={onClose} />);
    await click(byText('button', 'Delete'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(q('[role=dialog]')?.textContent).toContain('Deleting...');
    expect(byText<HTMLButtonElement>('button', 'Cancel')?.disabled).toBe(true);
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(0); });
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => { finish(); await wait(0); });
    expect(q('[role=dialog]')?.textContent).not.toContain('Deleting...');
  });

  it('error: a failing delete shows a message, keeps the dialog open and unlocks the buttons', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const onClose = vi.fn();
    mount(<ConfirmDeleteModal {...props} onConfirm={() => Promise.reject(new Error('server down'))} onClose={onClose} />);
    await click(byText('button', 'Delete'));
    await act(async () => { await wait(10); });
    expect(q('[role=alert]')?.textContent).toBe('Could not delete. Try again.');
    expect(byText<HTMLButtonElement>('button', 'Cancel')?.disabled).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
    expect(unhandled).not.toHaveBeenCalled();
    process.off('unhandledRejection', unhandled);
    quiet.mockRestore();
  });
});
