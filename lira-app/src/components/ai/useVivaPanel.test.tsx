import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, mount } from '../../test/render';
import { useVivaPanel } from './useVivaPanel';

type Opts = Parameters<typeof useVivaPanel>[0];
function Panel(props: Opts) {
  const { messagesEnd, inputBox } = useVivaPanel(props);
  return <div><input ref={inputBox} aria-label="message" /><div ref={messagesEnd} /></div>;
}
const base = (over: Partial<Opts> = {}): Opts => ({ isOpen: true, showSettings: false, maximized: false, setMaximized: vi.fn(), onClose: vi.fn(), messages: [], loading: false, ...over });
const pressEscape = () => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });

beforeEach(() => { vi.useFakeTimers(); Element.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('the Viva chat panel', () => {
  it('puts the cursor in the message box shortly after it opens', async () => {
    mount(<Panel {...base()} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(250); });
    expect(document.activeElement).toBe(document.querySelector('input'));
  });

  it('leaves the cursor alone while the settings are showing or the panel is closed', async () => {
    mount(<Panel {...base({ showSettings: true })} />);
    mount(<Panel {...base({ isOpen: false })} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(250); });
    expect(document.activeElement).toBe(document.body);
  });

  it('scrolls to the end when the conversation changes', () => {
    const handle = mount(<Panel {...base()} />);
    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    const before = scroll.mock.calls.length;
    handle.rerender(<Panel {...base({ messages: [1] })} />);
    expect(scroll.mock.calls.length).toBeGreaterThan(before);
    expect(scroll).toHaveBeenLastCalledWith({ behavior: 'smooth' });
  });

  it('closes on Escape, but first leaves the maximised view', () => {
    const maxed = base({ maximized: true });
    mount(<Panel {...maxed} />);
    pressEscape();
    expect(maxed.setMaximized).toHaveBeenCalledWith(false);
    expect(maxed.onClose).not.toHaveBeenCalled();
    cleanup();
    const normal = base();
    mount(<Panel {...normal} />);
    pressEscape();
    expect(normal.onClose).toHaveBeenCalledTimes(1);
  });

  it('ignores Escape and other keys while closed', () => {
    const closed = base({ isOpen: false });
    mount(<Panel {...closed} />);
    pressEscape();
    expect(closed.onClose).not.toHaveBeenCalled();
    cleanup();
    const open = base();
    mount(<Panel {...open} />);
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' })); });
    expect(open.onClose).not.toHaveBeenCalled();
  });
});
