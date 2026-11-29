import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, click, mount, q } from '../test/render';
import { pressable } from './pressable';

afterEach(cleanup);

const press = (el: Element | null, key: string) => act(() => { el?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); });

function row(onPress: () => void) {
  mount(<div id="row" {...pressable(onPress)}>Ticket <button type="button" id="inner">Edit</button></div>);
  return q('#row');
}

describe('pressable', () => {
  it('is announced as a button and can be reached with Tab', () => {
    const el = row(vi.fn());
    expect([el?.getAttribute('role'), el?.getAttribute('tabindex')]).toEqual(['button', '0']);
  });

  it('runs on a click, on Enter and on Space', async () => {
    const onPress = vi.fn();
    const el = row(onPress);
    await click(el);
    await press(el, 'Enter');
    await press(el, ' ');
    expect(onPress).toHaveBeenCalledTimes(3);
  });

  it('stops Space from scrolling the page, and ignores other keys', async () => {
    const onPress = vi.fn();
    const el = row(onPress);
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    await act(() => { el?.dispatchEvent(space); });
    await press(el, 'a');
    expect([space.defaultPrevented, onPress.mock.calls.length]).toEqual([true, 1]);
  });

  it('leaves Enter in a control inside the row to that control', async () => {
    const onPress = vi.fn();
    row(onPress);
    await press(q('#inner'), 'Enter');
    expect(onPress).not.toHaveBeenCalled();
  });
});
