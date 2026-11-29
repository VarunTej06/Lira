import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Issue } from '../../types/issue';
import { byText, cleanup, click, mount, q, qa } from '../../test/render';
import { SprintStrip } from './SprintStrip';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 9, 10, 0, 0));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const KEYS = ['2026-10', '2026-11', '2026-12'];
const t = (status: string, sprint: string) => ({ id: Math.random(), key: 'X-1', status, sprint, type: 'task', spaceId: 1 }) as unknown as Issue;

function show(sprint: string, scoped: Issue[] = []) {
  const onPick = vi.fn();
  mount(<SprintStrip sprint={sprint} keys={KEYS} scoped={scoped} onPick={onPick} />);
  return onPick;
}

describe('SprintStrip', () => {
  it('shows each sprint with how many of its tickets are done', () => {
    show('2026-11', [t('done', '2026-11'), t('todo', '2026-11'), t('done', '2026-10')]);
    const chips = qa('[data-active-sprint], button:not([aria-label])').filter(b => b.textContent?.includes('done'));
    expect(chips.map(c => c.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('1/2 done'), expect.stringContaining('1/1 done'), expect.stringContaining('0/0 done')]));
  });

  it('marks the sprint being viewed', () => {
    show('2026-12');
    expect(q('[data-active-sprint="true"]')?.textContent).toContain('Dec');
  });

  it('chips and arrows pick the sprint', async () => {
    const onPick = show('2026-11');
    await click(q('button[aria-label="Previous sprint"]'));
    expect(onPick).toHaveBeenLastCalledWith('2026-10');
    await click(q('button[aria-label="Next sprint"]'));
    expect(onPick).toHaveBeenLastCalledWith('2026-12');
    await click(byText('button', /Dec/));
    expect(onPick).toHaveBeenLastCalledWith('2026-12');
  });

  it('shows a Current button only when another sprint is open, and it goes back to the current one', async () => {
    const onPick = show('2026-12');
    await click(byText('button', 'Current'));
    expect(onPick).toHaveBeenCalledWith('2026-11');
    cleanup();
    show('2026-11');
    expect(byText('button', 'Current')).toBeUndefined();
  });
});
