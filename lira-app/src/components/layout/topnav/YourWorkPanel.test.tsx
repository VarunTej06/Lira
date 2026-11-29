import { afterEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount } from '../../../test/render';
import { makeIssue, makeSpace } from '../../../test/factories';
import { YourWorkPanel } from './YourWorkPanel';

afterEach(cleanup);

const space = makeSpace({ id: 1, name: 'Platform' });
function panel(over: Partial<Parameters<typeof YourWorkPanel>[0]> = {}) {
  const h = { setTab: vi.fn(), onPick: vi.fn() };
  mount(<YourWorkPanel tab="worked" items={[]} spaceMap={{ 1: space }} {...h} {...over} />);
  return h;
}

describe('YourWorkPanel', () => {
  it('lists each ticket with its key, title, space and a status icon', () => {
    panel({ items: [makeIssue({ key: 'P-1', title: 'Alpha', status: 'done' }), makeIssue({ key: 'P-2', title: 'Beta', status: 'inprogress' }), makeIssue({ key: 'P-3', title: 'Gamma', spaceId: 99 })] });
    const text = document.body.textContent ?? '';
    for (const part of ['P-1', 'Alpha', 'Beta', 'Platform', 'Gamma']) expect(text).toContain(part);
    expect(text).toContain('Space ·');
    expect(document.querySelectorAll('svg.text-emerald-400, svg.text-amber-400').length).toBe(2);
  });
  it('picks a ticket and switches tabs', async () => {
    const item = makeIssue({ key: 'P-1', title: 'Alpha' });
    const h = panel({ items: [item] });
    await click(byText('button', /Alpha/));
    expect(h.onPick).toHaveBeenCalledWith(item);
    await click(byText('button', 'Starred'));
    expect(h.setTab).toHaveBeenCalledWith('starred');
  });
  it('shows the right empty message for the starred tab and the others', () => {
    panel({ tab: 'starred' });
    expect(document.body.textContent).toContain('Star work items to see them here.');
    cleanup();
    panel({ tab: 'assigned' });
    expect(document.body.textContent).toContain('No items found.');
  });
});
