import { afterEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, press, q, qa, settle, typeInto } from '../../../test/render';
import { makeIssue, makeSpace } from '../../../test/factories';
import { must } from '../../../utils/must';
import { OmniSearch } from './OmniSearch';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const alpha = makeSpace({ id: 1, name: 'Alpha' });
const beta = makeSpace({ id: 2, name: 'Beta' });
const issues = [
  makeIssue({ key: 'AAA-1', title: 'Login page broken', spaceId: 1 }),
  makeIssue({ key: 'AAA-2', title: 'Logout button', spaceId: 1 }),
  makeIssue({ key: 'BBB-1', title: 'Login email', spaceId: 2 }),
];

function show(onSelect = vi.fn()) {
  mount(<OmniSearch issues={issues} spaces={[alpha, beta]} onSelectIssue={onSelect} />);
  return onSelect;
}
const input = () => must(q<HTMLInputElement>('input[type="text"]'));
const key = async (k: string) => { await press(k, input()); };

describe('OmniSearch', () => {
  it('shows matches grouped under their space name as the person types', async () => {
    show();
    await typeInto(input(), 'login');
    const text = document.body.textContent ?? '';
    expect(text).toContain('Alpha');
    expect(text).toContain('Beta');
    expect(text).toContain('AAA-1');
    expect(text).toContain('BBB-1');
    expect(text).not.toContain('Logout');
  });
  it('shows nothing for an empty query and for a query that matches nothing', async () => {
    show();
    expect(byText('button', /AAA-1/)).toBeUndefined();
    await typeInto(input(), 'zzzzz');
    expect(q('kbd')).toBeNull();
    expect(document.body.textContent).not.toContain('navigate');
  });
  it('opens the chosen result, clears the box and closes the list', async () => {
    const onSelect = show();
    await typeInto(input(), 'login');
    await click(must(byText('button', /BBB-1/)));
    expect(onSelect).toHaveBeenCalledWith(issues[2]);
    expect(input().value).toBe('');
    expect(document.body.textContent).not.toContain('navigate');
  });
  it('moves the highlight with the arrow keys and opens it with Enter', async () => {
    const onSelect = show();
    await typeInto(input(), 'login');
    await key('ArrowDown');
    await key('ArrowDown');
    await key('ArrowUp');
    await key('Enter');
    expect(onSelect).toHaveBeenCalledWith(issues[2]);
  });
  it('opens the first result with Enter straight away', async () => {
    const onSelect = show();
    await typeInto(input(), 'AAA-2');
    await key('Enter');
    expect(onSelect).toHaveBeenCalledWith(issues[1]);
  });
  it('closes the list on Escape and ignores keys when it is closed or has no results', async () => {
    const onSelect = show();
    await key('Enter');
    expect(onSelect).not.toHaveBeenCalled();
    await typeInto(input(), 'login');
    await key('Escape');
    expect(document.body.textContent).not.toContain('navigate');
    await key('Enter');
    expect(onSelect).not.toHaveBeenCalled();
  });
  it('clears the query with the clear button, and shows the "/" hint when empty', async () => {
    show();
    expect(q('kbd')?.textContent).toBe('/');
    await typeInto(input(), 'log');
    await click(q('button[aria-label="Clear search"]'));
    expect(input().value).toBe('');
    expect(q('kbd')?.textContent).toBe('/');
  });
  it('reopens the results when the box is focused again with text in it', async () => {
    show();
    await typeInto(input(), 'login');
    await click(document.body);
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await settle(5);
    expect(document.body.textContent).not.toContain('navigate');
    input().dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await settle(5);
    expect(document.body.textContent).toContain('navigate');
  });
  it('closes the results on a click outside', async () => {
    show();
    await typeInto(input(), 'login');
    expect(document.body.textContent).toContain('navigate');
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await settle(5);
    expect(document.body.textContent).not.toContain('navigate');
  });
});

describe('OmniSearch on a phone', () => {
  const phone = () => vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 639px)', addEventListener: () => undefined, removeEventListener: () => undefined }));
  it('is a button until tapped, then opens the box and focuses it', async () => {
    phone();
    show();
    expect(q('input')).toBeNull();
    await click(q('button[aria-label="Search work items"]'));
    await settle(80);
    expect(document.activeElement).toBe(input());
    expect(qa('button[aria-label="Search work items"]')).toHaveLength(0);
  });
});
