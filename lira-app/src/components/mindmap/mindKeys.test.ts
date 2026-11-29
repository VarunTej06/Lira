import { describe, expect, it, vi } from 'vitest';
import type { KeyboardEvent } from 'react';
import { EMPTY_FREE, addShape, newShape } from '../../utils/mindFree';
import { layoutMap } from '../../utils/mindLayout';
import { addChild, newMap } from '../../utils/mindmap';
import { handleMindKey, type KeyContext } from './mindKeys';

const nodes = addChild(newMap('m', 'Plan', 'now', 'r').nodes, 'r', 'a', 'Alpha');
const shape = newShape('box', 's', 50, 50);

const key = (k: string, init: Partial<KeyboardEvent> = {}) => ({ key: k, ctrlKey: false, metaKey: false, shiftKey: false, preventDefault: vi.fn(), ...init }) as unknown as KeyboardEvent;

function context(over: Partial<KeyContext> = {}): KeyContext {
  return {
    nodes, free: addShape(EMPTY_FREE, shape), boxes: layoutMap(nodes), selected: null, editing: null, tool: 'select', busy: false, readOnly: false,
    cancelTool: vi.fn(), onChange: vi.fn(), onFree: vi.fn(), onSelect: vi.fn(), onEditing: vi.fn(), onUndo: vi.fn(), onRedo: vi.fn(), onStyle: vi.fn(), addUnder: vi.fn(),
    ...over,
  };
}

describe('handleMindKey', () => {
  it('Escape stops a tool or a half-made line, and does nothing when there is nothing to stop', () => {
    const c = context({ tool: 'box' });
    handleMindKey(key('Escape'), c);
    expect(c.cancelTool).toHaveBeenCalled();
    const idle = context();
    handleMindKey(key('Escape'), idle);
    expect(idle.cancelTool).not.toHaveBeenCalled();
  });

  it('Ctrl+Z undoes, Ctrl+Y and Ctrl+Shift+Z redo', () => {
    const c = context();
    handleMindKey(key('z', { ctrlKey: true }), c);
    handleMindKey(key('y', { ctrlKey: true }), c);
    handleMindKey(key('Z', { ctrlKey: true, shiftKey: true }), c);
    expect(c.onUndo).toHaveBeenCalledTimes(1);
    expect(c.onRedo).toHaveBeenCalledTimes(2);
  });

  it('ignores everything while typing, and everything but the arrows when read only', () => {
    const typing = context({ editing: 'a', selected: 'a' });
    handleMindKey(key('Tab'), typing);
    expect(typing.addUnder).not.toHaveBeenCalled();
    const readOnly = context({ readOnly: true, selected: 'a' });
    handleMindKey(key('Delete'), readOnly);
    expect(readOnly.onChange).not.toHaveBeenCalled();
  });

  it('Tab and Enter add an idea under and beside the selected one, Ctrl+B styles it', () => {
    const c = context({ selected: 'a' });
    handleMindKey(key('Tab'), c);
    handleMindKey(key('Enter'), c);
    expect(c.addUnder).toHaveBeenCalledTimes(2);
    handleMindKey(key('b', { ctrlKey: true }), c);
    expect(c.onStyle).toHaveBeenCalledWith('bold');
  });

  it('Delete removes an idea and selects its parent, but the central idea stays', () => {
    const c = context({ selected: 'a' });
    handleMindKey(key('Delete'), c);
    expect(c.onChange).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ id: 'r' })]));
    expect(c.onSelect).toHaveBeenCalledWith('r');
    const root = context({ selected: 'r' });
    handleMindKey(key('Delete'), root);
    expect(root.onChange).not.toHaveBeenCalled();
  });

  it('Space folds the selected idea and F2 opens it for typing', () => {
    const c = context({ selected: 'a' });
    handleMindKey(key(' '), c);
    expect(c.onChange).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ id: 'a', collapsed: true })]));
    handleMindKey(key('F2'), c);
    expect(c.onEditing).toHaveBeenCalledWith('a');
  });

  it('moves a selected shape with the arrows (10, or 1 with Shift) and deletes it', () => {
    const c = context({ selected: 's' });
    handleMindKey(key('ArrowRight'), c);
    handleMindKey(key('ArrowUp', { shiftKey: true }), c);
    const [first, second] = (c.onFree as ReturnType<typeof vi.fn>).mock.calls.map(x => x[0].shapes[0]);
    expect(first.x).toBe(shape.x + 10);
    expect(second.y).toBe(shape.y - 1);
    handleMindKey(key('Backspace'), c);
    expect(c.onSelect).toHaveBeenCalledWith(null);
  });
});
