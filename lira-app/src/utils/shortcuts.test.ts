import { describe, expect, it, vi } from 'vitest';
import { ignoresShortcut, NO_PENDING, nextShortcut, SEQUENCE_MS, SHORTCUTS, SHOW_SHORTCUTS_EVENT, showShortcuts } from './shortcuts';

const press = (keys: string[], start = 1000, gap = 100) => {
  let pending = NO_PENDING;
  let action: string | undefined;
  keys.forEach((key, i) => { const r = nextShortcut(pending, key, start + i * gap); pending = r.pending; action = r.action ?? action; });
  return { action, pending };
};

describe('the shortcuts table', () => {
  it('lists every shortcut once, with the keys to press and what it does', () => {
    expect(SHORTCUTS.map(s => s.keys.join(' '))).toEqual(['Ctrl K', '/', 'c', 'g b', '?']);
    expect(new Set(SHORTCUTS.map(s => s.label)).size).toBe(SHORTCUTS.length);
  });
});

describe('reading the keys pressed', () => {
  it('runs a one-key shortcut at once, in either case', () => {
    expect(press(['c']).action).toBe('create');
    expect(press(['C']).action).toBe('create');
    expect(press(['?']).action).toBe('help');
  });
  it('waits after the first key of a pair, then runs the pair', () => {
    expect(press(['g'])).toEqual({ action: undefined, pending: { keys: ['g'], at: 1000 } });
    expect(press(['g', 'b']).action).toBe('board');
  });
  it('forgets the first key when the second comes too late', () => {
    expect(press(['g', 'b'], 1000, SEQUENCE_MS + 1).action).toBeUndefined();
  });
  it('lets a broken pair start again with the key that broke it', () => {
    expect(press(['g', 'x']).pending).toEqual(NO_PENDING);
    expect(press(['g', 'c']).action).toBe('create');
  });
  it('does nothing for the keys that have their own handler, unknown keys or a lone Shift', () => {
    expect(press(['/']).action).toBeUndefined();
    expect(press(['k', 'z', 'Enter']).action).toBeUndefined();
    expect(press(['g', 'Shift', 'b']).action).toBe('board');
  });
});

describe('when shortcuts stay out of the way', () => {
  const event = (target: EventTarget | null, over: Partial<KeyboardEvent> = {}) => ({ target, ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, ...over });
  it('ignores keys typed into a field, a text area, an editor or a dialog', () => {
    const input = document.createElement('input');
    const area = document.createElement('textarea');
    const editor = document.createElement('div'); editor.setAttribute('contenteditable', 'true');
    const dialog = document.createElement('div'); dialog.setAttribute('role', 'dialog'); const inside = document.createElement('button'); dialog.append(inside);
    for (const target of [input, area, editor, inside]) expect(ignoresShortcut(event(target))).toBe(true);
  });
  it('ignores keys held with Ctrl, Cmd or Alt, and keys something else already handled', () => {
    expect(ignoresShortcut(event(document.body, { ctrlKey: true }))).toBe(true);
    expect(ignoresShortcut(event(document.body, { metaKey: true }))).toBe(true);
    expect(ignoresShortcut(event(document.body, { altKey: true }))).toBe(true);
    expect(ignoresShortcut(event(document.body, { defaultPrevented: true }))).toBe(true);
  });
  it('listens on the page itself', () => {
    expect(ignoresShortcut(event(document.body))).toBe(false);
    expect(ignoresShortcut(event(null))).toBe(false);
  });
});

describe('asking for the shortcuts list', () => {
  it('tells whoever shows the list', () => {
    const heard = vi.fn();
    window.addEventListener(SHOW_SHORTCUTS_EVENT, heard);
    showShortcuts();
    window.removeEventListener(SHOW_SHORTCUTS_EVENT, heard);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
