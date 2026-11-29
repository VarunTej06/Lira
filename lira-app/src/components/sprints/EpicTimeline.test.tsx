import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Issue } from '../../types/issue';
import { byText, cleanup, click, mount, q, qa } from '../../test/render';
import { must } from '../../utils/must';
import { EpicTimeline } from './EpicTimeline';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 9, 10, 0, 0));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

let n = 100;
const t = (over: Partial<Issue>) => ({ id: ++n, key: `E-${n}`, title: `Item ${n}`, status: 'todo', sprint: '2026-11', type: 'task', spaceId: 1, ...over }) as unknown as Issue;
const KEYS = ['2026-10', '2026-11', '2026-12'];

function show(list: Issue[], over: Partial<Parameters<typeof EpicTimeline>[0]> = {}) {
  const cb = { onIssueClick: vi.fn(), onPickSprint: vi.fn() };
  mount(<EpicTimeline issues={list} keys={KEYS} scope="all" sprint="2026-11" {...cb} {...over} />);
  return cb;
}

describe('EpicTimeline', () => {
  it('says so when no epic has tickets', () => {
    show([t({ type: 'epic', title: 'Lonely' })]);
    expect(document.body.textContent).toContain('No epics with tickets yet');
    expect(q('[data-testid="epic-timeline"]')).toBeNull();
  });

  it('shows each epic with its done count and the tickets per sprint', () => {
    const epic = t({ type: 'epic', title: 'Checkout', key: 'EP-1' });
    show([epic, t({ parentId: epic.id, status: 'done', sprint: '2026-10' }), t({ epicId: epic.id, sprint: '2026-11' }), t({ parentId: epic.id, status: 'done', sprint: '2026-11' })]);
    const table = must(q('[data-testid="epic-timeline"]'));
    expect(table.textContent).toContain('EP-1');
    expect(table.textContent).toContain('2/3');
    expect(qa('button[title$="done in October 2026 Sprint"], button[title*="done in"]', table).map(b => b.textContent)).toEqual(['1/1', '1/2']);
  });

  it('a sprint column with no tickets between two used ones shows a span marker', () => {
    const epic = t({ type: 'epic' });
    show([epic, t({ parentId: epic.id, sprint: '2026-10' }), t({ parentId: epic.id, sprint: '2026-12' })]);
    expect(qa('[aria-hidden="true"].bg-gray-200').length).toBe(1);
  });

  it('only counts tickets of the chosen space and ignores subtasks of other epics', () => {
    const epic = t({ type: 'epic', spaceId: 2, title: 'Other space epic' });
    show([epic, t({ parentId: epic.id, spaceId: 2 })], { scope: 1 });
    expect(document.body.textContent).toContain('No epics with tickets yet');
  });

  it('skips an epic whose tickets sit in sprints that are not listed', () => {
    const epic = t({ type: 'epic' });
    show([epic, t({ parentId: epic.id, sprint: '2030-01' })]);
    expect(document.body.textContent).toContain('No epics with tickets yet');
  });

  it('clicking the epic, a sprint heading or a cell reports it', async () => {
    const epic = t({ type: 'epic', title: 'Checkout' });
    const cb = show([epic, t({ parentId: epic.id, sprint: '2026-11' })]);
    await click(byText('button', /Checkout/));
    expect(cb.onIssueClick).toHaveBeenCalledWith(epic);
    await click(q('th button'));
    expect(cb.onPickSprint).toHaveBeenCalledTimes(1);
    await click(q('button[title*="done in"]'));
    expect(cb.onPickSprint).toHaveBeenCalledWith('2026-11');
  });
});
