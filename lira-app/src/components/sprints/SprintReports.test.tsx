import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Issue } from '../../types/issue';
import { byText, cleanup, click, mount, q, qa, settle } from '../../test/render';
import { must } from '../../utils/must';
import { SprintReports } from './SprintReports';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 25, 10, 0, 0));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

let n = 0;
const t = (status: string, over: Partial<Issue> = {}) => ({
  id: ++n, key: `R-${n}`, title: `Report ticket ${n}`, status, sprint: '2026-11', type: 'task', spaceId: 1, storyPoints: 2, createdAt: new Date(2026, 10, 1, 9),
  statusLog: [], activity: [], ...over,
}) as unknown as Issue;

const finished = () => t('done', {
  resolvedAt: new Date(2026, 10, 5, 12),
  statusLog: [{ from: 'todo', to: 'inprogress', at: new Date(2026, 10, 3, 9) }, { from: 'inprogress', to: 'done', at: new Date(2026, 10, 5, 12) }],
});
const lateAdd = () => t('todo', { createdAt: new Date(2026, 10, 18, 9), title: 'Added late' });

function show(list: Issue[], over: Partial<Parameters<typeof SprintReports>[0]> = {}) {
  const onIssueClick = vi.fn();
  mount(<SprintReports issues={list} sprint="2026-11" scope="all" onIssueClick={onIssueClick} {...over} />);
  return onIssueClick;
}

describe('SprintReports', () => {
  it('shows done counts, points and lead and cycle time of finished tickets', async () => {
    show([finished(), t('todo')]);
    await settle();
    const text = must(q('[data-testid="sprint-reports"]')).textContent ?? '';
    expect(text).toContain('Lead time (average)');
    expect(text).toContain('4.1 days');
    expect(text).toContain('median');
    expect(text).toContain('Points done');
    expect(q('svg[aria-label^="Burnup chart"]')).not.toBeNull();
    expect(q('svg[aria-label="Cumulative flow chart"]')).not.toBeNull();
  });

  it('with nothing finished the times read n/a and say why', () => {
    show([t('todo')]);
    const text = document.body.textContent ?? '';
    expect(text).toContain('no finished tickets');
    expect(text).toContain('starts when a ticket enters In Progress');
    expect(text).toContain('n/a');
  });

  it('lists tickets added after the first days as scope changes and opens one on click', async () => {
    const late = lateAdd();
    const onIssueClick = show([finished(), late]);
    const row = must(byText('button', /Added late/));
    expect(row.textContent).toContain('Added');
    expect(document.body.textContent).toContain('1 added · 0 taken out');
    await click(row);
    expect(onIssueClick).toHaveBeenCalledWith(late);
  });

  it('says so when no tickets were added or removed', () => {
    show([finished()]);
    expect(document.body.textContent).toContain('No tickets were added or removed after the first day.');
  });

  it('shows a ticket that left the sprint as removed', () => {
    const left = t('todo', { sprint: '2026-12', activity: [{ id: 'a', type: 'field_change', oldValue: 'November 2026', newValue: 'December 2026', author: 'VY', createdAt: new Date(2026, 10, 20, 9) }] as Issue['activity'] });
    show([finished(), left]);
    expect(document.body.textContent).toMatch(/taken out/);
  });

  it('an empty sprint shows the not-started notes in both charts', () => {
    show([], { sprint: '2026-12' });
    expect(qa('p').filter(p => p.textContent === 'The sprint has not started yet.').length).toBeGreaterThan(0);
  });

  it('only counts tickets of the chosen space', () => {
    show([t('done', { spaceId: 2, title: 'Other space' }), t('todo', { spaceId: 1 })], { scope: 1 });
    expect(must(q('[data-testid="sprint-reports"]')).textContent).toContain('0/1');
  });

  it('Markdown downloads a file named after the sprint', async () => {
    const created: Blob[] = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => { created.push(b); return 'blob:x'; }, revokeObjectURL: vi.fn() }));
    const names: string[] = [];
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    show([finished()]);
    await click(byText('button', /Markdown/));
    expect(clicked).toHaveBeenCalledTimes(1);
    expect(names[0]).toMatch(/-report\.md$/);
    expect(created[0].type).toBe('text/markdown');
    vi.unstubAllGlobals();
  });

  it('PDF opens the print window; a blocked pop-up does nothing', async () => {
    const write = vi.fn();
    const win = { document: { open: vi.fn(), write, close: vi.fn() }, focus: vi.fn(), print: vi.fn(), onload: null as null | (() => void) };
    const open = vi.spyOn(window, 'open').mockReturnValueOnce(win as unknown as Window).mockReturnValueOnce(null);
    show([finished()]);
    await click(byText('button', /PDF/));
    expect(open).toHaveBeenCalledTimes(1);
    expect(String(write.mock.calls[0][0])).toContain('<html');
    await click(byText('button', /PDF/));
    expect(open).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenCalledTimes(1);
  });
});
