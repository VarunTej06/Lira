import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const edition = vi.hoisted(() => ({ hosted: false }));
vi.mock('../../../utils/edition', async importOriginal => ({ ...(await importOriginal<typeof import('../../../utils/edition')>()), isHosted: () => edition.hosted }));
import type { SuggestionKeyDownProps, SuggestionProps } from '@tiptap/suggestion';
import { mentionSuggestion } from './mentions';
import { saveDirectory } from '../../../utils/standupUtils';
import { must } from '../../../utils/must';

type Person = { id: string; label: string };
type Hooks = ReturnType<NonNullable<typeof mentionSuggestion.render>>;

const people: Person[] = [{ id: 'a', label: 'Ann' }, { id: 'b', label: 'Bob' }];
const propsOf = (items: Person[], command = vi.fn()): SuggestionProps<Person> =>
  ({ items, command, clientRect: () => new DOMRect(10, 20, 5, 15) }) as unknown as SuggestionProps<Person>;
const keyOf = (key: string): SuggestionKeyDownProps => ({ event: new KeyboardEvent('keydown', { key }) }) as SuggestionKeyDownProps;
const list = () => document.querySelector<HTMLElement>('.lira-mention-list');
const names = () => Array.from(document.querySelectorAll('.lira-mention-item')).map(e => e.textContent);
const selected = () => document.querySelector('.is-selected')?.textContent;

beforeEach(() => { localStorage.clear(); edition.hosted = false; });
afterEach(() => { document.body.innerHTML = ''; localStorage.clear(); });

const find = (query: string): Person[] => must(mentionSuggestion.items)({ query, editor: undefined as never, signal: new AbortController().signal }) as Person[];

describe('the list of people after typing @', () => {
  it('offers the person using Lira and the people directory in the local edition, matching any part of a name, ignoring case', () => {
    localStorage.setItem('lira_user_name', 'Mia Lowe');
    saveDirectory({ sarah: { key: 'sarah', name: 'Sarah Connor', email: 's@x.io' } });
    expect(find('').map(p => p.label)).toEqual(['Mia Lowe', 'Sarah Connor']);
    expect(find('SAR').map(p => p.label)).toEqual(['Sarah Connor']);
  });

  it('edge case: the local edition no longer offers the built-in sample team', () => {
    localStorage.setItem('lira_user_name', 'Mia Lowe');
    expect(find('').map(p => p.label)).toEqual(['Mia Lowe']);
  });

  it('keeps the built-in team and the directory in the hosted edition', () => {
    edition.hosted = true;
    expect(find('').map(p => p.label)).toEqual(['Varuntej Yadla', 'Alex Morgan', 'Sarah Connor', 'Dev Team']);
  });

  it('adds people from the team directory once, using their email when they have no name', () => {
    edition.hosted = true;
    saveDirectory({
      k1: { key: 'k1', name: 'Zed Zane', email: 'zed@x.io' },
      k2: { key: 'k2', name: '', email: 'mail-only@x.io' },
      k3: { key: 'k3', name: 'alex morgan', email: 'dup@x.io' },
    } as never);
    const found = must(mentionSuggestion.items)({ query: 'a', editor: undefined as never, signal: new AbortController().signal }) as Person[];
    const labels = found.map(p => p.label);
    expect(labels).toContain('Zed Zane');
    expect(labels).toContain('mail-only@x.io');
    expect(labels.filter(l => l.toLowerCase() === 'alex morgan')).toHaveLength(1);
  });

  it('finds no one for a query nobody matches', () => {
    expect(find('zzzz')).toEqual([]);
  });
});

describe('the pop-up list', () => {
  const start = (items = people, command = vi.fn()): Hooks => {
    const hooks = must(mentionSuggestion.render)();
    hooks.onStart?.(propsOf(items, command));
    return hooks;
  };

  it('opens as a labelled list under the cursor with the first person selected, and goes away on exit', () => {
    const hooks = start();
    expect(list()?.getAttribute('role')).toBe('listbox');
    expect(names()).toEqual(['Ann', 'Bob']);
    expect(selected()).toBe('Ann');
    expect(list()?.style.top).toBe('41px');
    hooks.onExit?.(propsOf([]));
    expect(list()).toBeNull();
  });

  it('moves the selection with Down and Up, wrapping round at both ends', () => {
    const hooks = start();
    expect(hooks.onKeyDown?.(keyOf('ArrowDown'))).toBe(true);
    expect(selected()).toBe('Bob');
    hooks.onKeyDown?.(keyOf('ArrowDown'));
    expect(selected()).toBe('Ann');
    hooks.onKeyDown?.(keyOf('ArrowUp'));
    expect(selected()).toBe('Bob');
  });

  it('picks the selected person with Enter or Tab', () => {
    const command = vi.fn();
    const hooks = start(people, command);
    hooks.onKeyDown?.(keyOf('ArrowDown'));
    expect(hooks.onKeyDown?.(keyOf('Enter'))).toBe(true);
    expect(hooks.onKeyDown?.(keyOf('Tab'))).toBe(true);
    expect(command).toHaveBeenNthCalledWith(1, people[1]);
    expect(command).toHaveBeenNthCalledWith(2, people[1]);
  });

  it('picks a person by mouse without taking focus from the editor', () => {
    const command = vi.fn();
    start(people, command);
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    document.querySelectorAll('.lira-mention-item')[1].dispatchEvent(press);
    expect(command).toHaveBeenCalledWith(people[1]);
    expect(press.defaultPrevented).toBe(true);
  });

  it('closes on Escape and ignores other keys', () => {
    const hooks = start();
    expect(hooks.onKeyDown?.(keyOf('x'))).toBe(false);
    expect(list()).not.toBeNull();
    expect(hooks.onKeyDown?.(keyOf('Escape'))).toBe(true);
    expect(list()).toBeNull();
  });

  it('says no one was found, and lets keys through, when nothing matches', () => {
    const hooks = start([]);
    expect(list()?.textContent).toBe('No one found');
    expect(hooks.onKeyDown?.(keyOf('Enter'))).toBe(false);
  });

  it('redraws from the new matches, back at the first, when the query changes', () => {
    const hooks = start();
    hooks.onKeyDown?.(keyOf('ArrowDown'));
    hooks.onUpdate?.(propsOf([{ id: 'c', label: 'Cy' }, { id: 'd', label: 'Di' }]));
    expect(names()).toEqual(['Cy', 'Di']);
    expect(selected()).toBe('Cy');
  });

  it('keeps the list on screen when the cursor is near the right edge', () => {
    const hooks = must(mentionSuggestion.render)();
    hooks.onStart?.({ ...propsOf(people), clientRect: () => new DOMRect(5000, 0, 1, 1) } as SuggestionProps<Person>);
    expect(list()?.style.left).toBe(`${window.innerWidth - 220}px`);
  });
});
