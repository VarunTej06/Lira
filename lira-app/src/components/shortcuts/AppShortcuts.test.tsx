import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, mount, press, q, settle } from '../../test/render';
import { AppShortcuts } from './AppShortcuts';

afterEach(cleanup);

describe('AppShortcuts', () => {
  it('creates with c, opens the board with g then b, and shows the list with ?', async () => {
    const onCreate = vi.fn(); const onBoard = vi.fn();
    mount(<AppShortcuts onCreate={onCreate} onBoard={onBoard} />);
    await press('c'); await press('g'); await press('b');
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onBoard).toHaveBeenCalledTimes(1);
    await press('?');
    await settle();
    expect(q('[role="dialog"]')?.textContent).toContain('Keyboard shortcuts');
  });
  it('ignores c pressed inside the open list', async () => {
    const onCreate = vi.fn();
    mount(<AppShortcuts onCreate={onCreate} onBoard={vi.fn()} />);
    await press('?');
    await settle();
    await press('c', q('[role="dialog"] dl') ?? document);
    expect(onCreate).not.toHaveBeenCalled();
  });
});
