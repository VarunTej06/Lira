import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, click, mount, q, qa } from '../../test/render';
import { TabBar } from './TabBar';

const TABS = [{ id: 'calls', label: 'Calls' }, { id: 'notes', label: 'Notes' }] as const;
afterEach(cleanup);

describe('tab bar', () => {
  it('marks the chosen tab, wires each tab to the panel by id, and names the list', () => {
    mount(<TabBar tabs={TABS} value="notes" onChange={() => undefined} label="Calls or notes" idPrefix="x" />);
    expect(q('[role="tablist"]')?.getAttribute('aria-label')).toBe('Calls or notes');
    const tabs = qa('[role="tab"]');
    expect(tabs.map(t => t.getAttribute('aria-selected'))).toEqual(['false', 'true']);
    expect(tabs.map(t => t.id)).toEqual(['x-tab-calls', 'x-tab-notes']);
    expect(tabs.every(t => t.getAttribute('aria-controls') === 'x-panel' && t.getAttribute('type') === 'button')).toBe(true);
  });

  it('tells which tab was pressed, including the one already chosen', async () => {
    const onChange = vi.fn();
    mount(<TabBar tabs={TABS} value="calls" onChange={onChange} label="Tabs" idPrefix="y" />);
    await click(qa('[role="tab"]')[1]);
    await click(qa('[role="tab"]')[0]);
    expect(onChange.mock.calls).toEqual([['notes'], ['calls']]);
  });
});
