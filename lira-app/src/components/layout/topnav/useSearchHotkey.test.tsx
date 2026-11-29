import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRef } from 'react';
import { cleanup, mount, q } from '../../../test/render';
import { useSearchHotkey } from './useSearchHotkey';

afterEach(cleanup);

function Probe({ setOpen }: { setOpen: (o: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useSearchHotkey(ref, setOpen);
  return <div><input data-testid="search" ref={ref} /><input data-testid="other" /></div>;
}
const keydown = (init: KeyboardEventInit) => {
  const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  document.dispatchEvent(e);
  return e;
};

describe('useSearchHotkey', () => {
  it('focuses the search box and opens it on Ctrl+K', () => {
    const setOpen = vi.fn();
    mount(<Probe setOpen={setOpen} />);
    const e = keydown({ key: 'k', ctrlKey: true });
    expect(setOpen).toHaveBeenCalledWith(true);
    expect(document.activeElement).toBe(q('[data-testid="search"]'));
    expect(e.defaultPrevented).toBe(true);
  });
  it('also answers to Cmd+K and to "/" outside a field', () => {
    const setOpen = vi.fn();
    mount(<Probe setOpen={setOpen} />);
    keydown({ key: 'k', metaKey: true });
    (document.activeElement as HTMLElement).blur();
    keydown({ key: '/' });
    expect(setOpen).toHaveBeenCalledTimes(2);
  });
  it('leaves "/" alone while the person types in another field, and ignores other keys', () => {
    const setOpen = vi.fn();
    mount(<Probe setOpen={setOpen} />);
    q('[data-testid="other"]')?.focus();
    const e = keydown({ key: '/' });
    keydown({ key: 'k' });
    expect(setOpen).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
  });
  it('stops listening once unmounted', () => {
    const setOpen = vi.fn();
    const h = mount(<Probe setOpen={setOpen} />);
    h.unmount();
    keydown({ key: 'k', ctrlKey: true });
    expect(setOpen).not.toHaveBeenCalled();
  });
});
