import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Issue } from '../../types/issue';
import { byText, cleanup, click, mount, q, qa, settle } from '../../test/render';
import { makeSpace } from '../../test/factories';
import { setSprintMeta } from '../../utils/sprintUtils';
import { must } from '../../utils/must';
import { SprintsOverview } from './SprintsOverview';

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 9, 10, 0, 0));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

let n = 200;
const t = (status: string, sprint: string, over: Partial<Issue> = {}) => ({ id: ++n, key: `S-${n}`, title: `T${n}`, status, sprint, type: 'task', spaceId: 1, storyPoints: 1, createdAt: new Date(2026, 9, 1), ...over }) as unknown as Issue;
const SPACES = [makeSpace({ id: 1, name: 'Alpha' }), makeSpace({ id: 2, name: 'Beta' })];

function show(list: Issue[]) {
  const cb = { onOpenSprint: vi.fn(), onCreateSprint: vi.fn(), onOpenAllTickets: vi.fn() };
  mount(<SprintsOverview spaces={SPACES} issues={list} {...cb} />);
  return cb;
}

describe('SprintsOverview', () => {
  it('shows the active sprint progress, the finished-sprint averages and carried tickets', async () => {
    show([
      t('done', '2026-10'), t('done', '2026-10'), t('todo', '2026-10'),
      t('done', '2026-11'), t('todo', '2026-11', { sprintHistory: [{ sprint: '2026-10', at: new Date(2026, 9, 31) }] as unknown as Issue['sprintHistory'] }),
    ]);
    await settle(1500);
    const text = document.body.textContent ?? '';
    expect(text).toContain('Active sprint');
    expect(text).toContain('1/2 done');
    expect(text).toContain('over 1 finished sprints');
    expect(text).toContain('1 stuck in ended sprints');
  });

  it('an empty workspace shows zero progress and no rollover prompt', () => {
    show([]);
    expect(document.body.textContent).toContain('0/0 done');
    expect(q('[data-testid="overview-rollover"]')).toBeNull();
  });

  it('asks to carry over an ended sprint that still has open tickets, and Review opens it', async () => {
    const cb = show([t('todo', '2026-10'), t('done', '2026-10')]);
    const notice = must(q('[data-testid="overview-rollover"]'));
    expect(notice.textContent).toContain('ended with 1 unfinished ticket');
    await click(byText('button', 'Review', notice));
    expect(cb.onOpenSprint).toHaveBeenCalledWith('2026-10');
  });

  it('does not ask again once the sprint was closed', () => {
    setSprintMeta('all', '2026-10', { completedAt: '2026-11-01T10:00:00.000Z' });
    show([t('todo', '2026-10')]);
    expect(q('[data-testid="overview-rollover"]')).toBeNull();
  });

  it('lists every sprint in the table, shows its goal, and a row opens the sprint', async () => {
    setSprintMeta('all', '2026-11', { goal: 'Ship checkout' });
    const cb = show([t('done', '2026-10'), t('todo', '2026-11')]);
    const row = must(byText('tr', /November 2026 Sprint/));
    expect(row.textContent).toContain('Ship checkout');
    await click(row);
    expect(cb.onOpenSprint).toHaveBeenCalledWith('2026-11');
    expect(document.body.textContent).toMatch(/\d+ sprints/);
  });

  it('shows done over total per space, and None where a space has no tickets', () => {
    show([t('done', '2026-11', { spaceId: 1 }), t('todo', '2026-11', { spaceId: 1 })]);
    const matrix = must(byText('section', /Done \/ total by space/));
    expect(must(byText('tr', /Alpha/, matrix)).textContent).toContain('1/2');
    expect(must(byText('tr', /Beta/, matrix)).textContent).toContain('None');
  });

  it('the header buttons open all tickets and create a sprint', async () => {
    const cb = show([]);
    await click(byText('button', 'All tickets'));
    await click(byText('button', /New sprint/));
    expect(cb.onOpenAllTickets).toHaveBeenCalledTimes(1);
    expect(cb.onCreateSprint).toHaveBeenCalledTimes(1);
  });

  it('velocity bars open their sprint', async () => {
    const cb = show([t('done', '2026-10'), t('done', '2026-11')]);
    const bar = must(qa('button').find(b => b.title.startsWith('November 2026 Sprint: ')));
    await click(bar);
    expect(cb.onOpenSprint).toHaveBeenCalledWith('2026-11');
  });
});
