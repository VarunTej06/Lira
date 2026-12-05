import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, mount, press } from '../test/render';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';

afterEach(cleanup);

const handlers = () => ({ create: vi.fn(), board: vi.fn(), help: vi.fn() });
function Probe({ on }: { on: ReturnType<typeof handlers> }) {
  useKeyboardShortcuts(on);
  return <input aria-label="Title" />;
}

describe('useKeyboardShortcuts', () => {
  it('runs the handler for c, g then b, and ?', async () => {
    const on = handlers();
    mount(<Probe on={on} />);
    await press('c'); await press('g'); await press('b'); await press('?');
    expect([on.create.mock.calls.length, on.board.mock.calls.length, on.help.mock.calls.length]).toEqual([1, 1, 1]);
  });
  it('does not fire while the person types in a field', async () => {
    const on = handlers();
    const { host } = mount(<Probe on={on} />);
    const input = host.querySelector('input');
    await press('c', input ?? document); await press('?', input ?? document);
    expect(on.create).not.toHaveBeenCalled();
    expect(on.help).not.toHaveBeenCalled();
  });
  it('uses the newest handlers and stops listening once unmounted', async () => {
    const first = handlers(); const second = handlers();
    const view = mount(<Probe on={first} />);
    view.rerender(<Probe on={second} />);
    await press('c');
    expect(first.create).not.toHaveBeenCalled();
    expect(second.create).toHaveBeenCalledTimes(1);
    view.unmount();
    await press('c');
    expect(second.create).toHaveBeenCalledTimes(1);
  });
});
