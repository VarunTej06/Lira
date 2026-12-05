import { isEditable } from './isEditable';

export type ShortcutAction = 'create' | 'board' | 'help';
/** A row of the shortcuts list. A row without an action is handled by its own code (the palette, the search box) and is only listed. */
export interface Shortcut { keys: readonly string[]; label: string; action?: ShortcutAction }

/** The one list of keyboard shortcuts: the key handler and the help dialog both read it. */
export const SHORTCUTS: readonly Shortcut[] = [
  { keys: ['Ctrl', 'K'], label: 'Open the command palette (Cmd+K on a Mac)' },
  { keys: ['/'], label: 'Search tickets' },
  { keys: ['c'], label: 'Create a ticket', action: 'create' },
  { keys: ['g', 'b'], label: 'Open the board of the current space', action: 'board' },
  { keys: ['?'], label: 'Show the keyboard shortcuts', action: 'help' },
];

/** The keys of a pair pressed so far, and when the first one was. */
export interface Pending { keys: readonly string[]; at: number }
export const NO_PENDING: Pending = { keys: [], at: 0 };
/** How long the second key of a pair (g, then b) may take. */
export const SEQUENCE_MS = 1500;
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock']);

const sameStart = (keys: readonly string[], typed: readonly string[]) => typed.every((k, i) => keys[i] === k);

/** The shortcut a key completes, if any, and the keys to remember for the next one. A pair that breaks starts again from the key that broke it. */
export function nextShortcut(pending: Pending, key: string, now: number): { action?: ShortcutAction; pending: Pending } {
  if (MODIFIERS.has(key)) return { pending };
  const before = now - pending.at > SEQUENCE_MS ? [] : pending.keys;
  const typed = [...before, key.length === 1 ? key.toLowerCase() : key];
  const keyed = SHORTCUTS.filter(s => s.action);
  const done = keyed.find(s => s.keys.length === typed.length && sameStart(s.keys, typed));
  if (done) return { action: done.action, pending: NO_PENDING };
  if (keyed.some(s => s.keys.length > typed.length && sameStart(s.keys, typed))) return { pending: { keys: typed, at: before.length ? pending.at : now } };
  return before.length ? nextShortcut(NO_PENDING, key, now) : { pending: NO_PENDING };
}

type KeyInfo = Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'defaultPrevented'> & { target: EventTarget | null };

/** Shortcuts never fire while the person is typing, inside a dialog, with Ctrl, Cmd or Alt held, or for a key something else took. */
export const ignoresShortcut = (e: KeyInfo): boolean =>
  e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target) || !!(e.target as HTMLElement | null)?.closest?.('[role="dialog"]');

export const SHOW_SHORTCUTS_EVENT = 'lira-show-shortcuts';
/** Opens the shortcuts list from anywhere (the "?" key, the Shortcuts item in a space's More menu). */
export const showShortcuts = (): void => { window.dispatchEvent(new Event(SHOW_SHORTCUTS_EVENT)); };
