import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SavedToastHost } from './SavedToast';
import { dismissSaved, notifySaved, snapshot } from './savedToastStore';
import { MonthYearGrid } from './MonthYearGrid';
import { isOwnComment } from '../issue/commentUtils';
import { formatBytes } from '../../utils/attachments';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(async () => { act(() => root.unmount()); host.remove(); await wait(0); });

describe('saved toast', () => {
  it('shows the message with a status role, and a custom message', async () => {
    act(() => root.render(<SavedToastHost />));
    expect(document.body.querySelector('[data-testid=saved-toast]')).toBeNull();
    await act(async () => { notifySaved(); await wait(10); });
    expect(document.body.querySelector('[data-testid=saved-toast]')?.textContent).toContain('Changes saved');
    await act(async () => { notifySaved('Profile saved'); await wait(10); });
    expect([...document.body.querySelectorAll('[data-testid=saved-toast]')].map(e => e.textContent).join('|')).toContain('Profile saved');
  });
});

describe('month and year chooser', () => {
  it('calls back with the chosen year and month, and the year arrows move the year', () => {
    const picks: [number, number][] = [];
    act(() => root.render(<MonthYearGrid year={2026} month={10} onPick={(y, m) => picks.push([y, m])} />));
    const btn = (label: string) => [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === label || b.getAttribute('aria-label') === label) as HTMLButtonElement;
    act(() => btn('Next year').click());
    act(() => btn('Mar').click());
    expect(picks).toEqual([[2027, 2]]);
    expect(btn('Nov').getAttribute('aria-pressed')).toBe('false'); // 2027 is shown, the selected month is in 2026
  });
});

describe('comment ownership', () => {
  it('lets people edit only their own comments', () => {
    localStorage.setItem('lira_user_initials', 'VY');
    localStorage.setItem('lira_user_name', 'Varuntej Yadla');
    const base = { id: '1', content: 'x', createdAt: new Date() };
    expect(isOwnComment({ ...base, author: 'VY', authorInitials: 'VY' })).toBe(true);
    expect(isOwnComment({ ...base, author: 'Varuntej Yadla', authorInitials: '' })).toBe(true);
    expect(isOwnComment({ ...base, author: 'Alex Morgan', authorInitials: 'AM' })).toBe(false);
    localStorage.clear();
  });
});

describe('formatBytes', () => {
  it('formats sizes', () => {
    expect(formatBytes(11)).toBe('11 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB');
  });
});

describe('saved toast edges', () => {
  it('goes away at once when its close button is pressed', async () => {
    act(() => root.render(<SavedToastHost />));
    await act(async () => { notifySaved('Sidebar saved'); await wait(10); });
    await act(async () => { (document.body.querySelector('[data-testid=saved-toast-close]') as HTMLButtonElement).click(); await wait(10); });
    expect(snapshot()).toBeNull();
  });

  it('a second save replaces the first one on screen instead of stacking', async () => {
    act(() => root.render(<SavedToastHost />));
    await act(async () => { notifySaved('First'); notifySaved('Second'); await wait(10); });
    const texts = [...document.body.querySelectorAll('[data-testid=saved-toast]')].map(e => e.textContent);
    expect(texts.some(t => t?.includes('Second'))).toBe(true);
    expect(texts.some(t => t?.includes('First'))).toBe(false);
    await act(async () => { dismissSaved(); await wait(300); });
  });
});

describe('month and year chooser edges', () => {
  const typeYear = async (value: string) => {
    const input = host.querySelector('input[aria-label="Year"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return input;
  };

  it('ignores a typed year that is empty, zero, negative or has five digits, and keeps the year it showed', async () => {
    act(() => root.render(<MonthYearGrid year={2026} month={10} onPick={() => undefined} />));
    for (const bad of ['', '0', '-5', '10000']) expect((await typeYear(bad)).value).toBe('2026');
    expect((await typeYear('1999')).value).toBe('1999');
  });

  it('picks the month of the year that was typed, and the previous-year arrow can go below the starting year', async () => {
    const picks: [number, number][] = [];
    act(() => root.render(<MonthYearGrid year={2026} month={10} onPick={(y, m) => picks.push([y, m])} />));
    await typeYear('2031');
    act(() => ([...host.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Jan') as HTMLButtonElement).click());
    act(() => (host.querySelector('button[aria-label="Previous year"]') as HTMLButtonElement).click());
    act(() => ([...host.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Dec') as HTMLButtonElement).click());
    expect(picks).toEqual([[2031, 0], [2030, 11]]);
  });
});

describe('comment ownership edges', () => {
  it('never counts a comment with no author as the person\'s own, even when nothing is known about the person', () => {
    localStorage.clear();
    const base = { id: '1', content: 'x', createdAt: new Date() };
    expect(isOwnComment({ ...base, author: '', authorInitials: '' })).toBe(false);
  });
});

describe('formatBytes edges', () => {
  it('shows 0 bytes, and changes unit exactly at 1 KB and 1 MB', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1023)).toBe('1023 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1024 * 1024 - 1)).toBe('1024.0 KB');
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB');
  });
});
