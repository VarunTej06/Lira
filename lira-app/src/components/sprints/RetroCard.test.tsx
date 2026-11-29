import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, q, qa } from '../../test/render';
import { getSprintMeta, setSprintMeta } from '../../utils/sprintUtils';
import { RetroCard } from './RetroCard';

beforeEach(() => { localStorage.clear(); });
afterEach(cleanup);

function show() {
  const cb = { onEdit: vi.fn(), onChanged: vi.fn() };
  mount(<RetroCard sprint="2026-11" scope="all" version={0} {...cb} />);
  return cb;
}

describe('RetroCard', () => {
  it('shows nothing when the sprint has no retrospective yet', () => {
    show();
    expect(q('[data-testid="retro-card"]')).toBeNull();
  });

  it('lists what went well and what did not, with "Nothing recorded." for an empty column', () => {
    setSprintMeta('all', '2026-11', { retro: { wentWell: ['Shipped early'], didnt: [], actions: [] } });
    show();
    const text = document.body.textContent ?? '';
    expect(text).toContain('Shipped early');
    expect(text).toContain('Nothing recorded.');
    expect(text).not.toContain('Actions');
  });

  it('shows when it was saved and Edit opens the editor', async () => {
    setSprintMeta('all', '2026-11', { retro: { wentWell: ['a'], didnt: ['b'], actions: [], savedAt: '2026-11-09T10:00:00.000Z' } });
    const cb = show();
    expect(document.body.textContent).toContain('saved ');
    await click(byText('button', 'Edit'));
    expect(cb.onEdit).toHaveBeenCalledTimes(1);
  });

  it('ticking an action saves it as done and tells the parent; ticking again undoes it', async () => {
    setSprintMeta('all', '2026-11', { retro: { wentWell: [], didnt: [], actions: [{ text: 'Write runbook', done: false }, { text: 'Fix CI', done: true }] } });
    const cb = show();
    const boxes = qa<HTMLInputElement>('input[type="checkbox"]');
    expect(boxes.map(b => b.checked)).toEqual([false, true]);
    await click(boxes[0]);
    expect(getSprintMeta('all', '2026-11').retro?.actions).toEqual([{ text: 'Write runbook', done: true }, { text: 'Fix CI', done: true }]);
    expect(cb.onChanged).toHaveBeenCalledTimes(1);
    await click(qa<HTMLInputElement>('input[type="checkbox"]')[1]);
    expect(getSprintMeta('all', '2026-11').retro?.actions[1].done).toBe(false);
  });
});
