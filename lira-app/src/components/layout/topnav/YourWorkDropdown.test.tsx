import { afterEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, press, settle } from '../../../test/render';
import { makeIssue, makeSpace } from '../../../test/factories';
import { must } from '../../../utils/must';
import { YourWorkDropdown } from './YourWorkDropdown';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const space = makeSpace({ id: 1, name: 'Platform' });
const older = makeIssue({ key: 'W-1', title: 'Older', updatedAt: new Date('2026-01-01') });
const newer = makeIssue({ key: 'W-2', title: 'Newer', updatedAt: new Date('2026-06-01') });
const open = () => click(must(byText('button', /Your work/)));
const touch = () => vi.stubGlobal('matchMedia', () => ({ matches: false }));

describe('YourWorkDropdown', () => {
  it('lists the most recently touched tickets first when opened', async () => {
    touch();
    mount(<YourWorkDropdown issues={[older, newer]} spaces={[space]} />);
    expect(document.body.textContent).not.toContain('Newer');
    await open();
    const text = document.body.textContent ?? '';
    expect(text.indexOf('Newer')).toBeGreaterThan(-1);
    expect(text.indexOf('Newer')).toBeLessThan(text.indexOf('Older'));
  });
  it('closes again on a second tap on a touch screen, and on Escape', async () => {
    touch();
    mount(<YourWorkDropdown issues={[newer]} spaces={[space]} />);
    await open();
    await open();
    expect(document.body.textContent).not.toContain('Newer');
    await open();
    await press('Escape');
    expect(document.body.textContent).not.toContain('Newer');
  });
  it('stays open on a second click with a mouse, and closes on a click outside', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    mount(<YourWorkDropdown issues={[newer]} spaces={[space]} />);
    await open();
    await open();
    expect(document.body.textContent).toContain('Newer');
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await settle(5);
    expect(document.body.textContent).not.toContain('Newer');
  });
  it('switches tab, and opens a picked ticket and closes', async () => {
    touch();
    const onSelect = vi.fn();
    mount(<YourWorkDropdown issues={[newer]} spaces={[space]} onSelectIssue={onSelect} />);
    await open();
    await click(must(byText('button', 'Starred')));
    expect(document.body.textContent).toContain('Star work items to see them here.');
    await click(must(byText('button', 'Worked on')));
    await click(must(byText('button', /Newer/)));
    expect(onSelect).toHaveBeenCalledWith(newer);
    expect(document.body.textContent).not.toContain('Worked on');
  });
});
