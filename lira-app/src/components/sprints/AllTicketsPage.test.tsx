import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Issue } from '../../types/issue';
import { byText, choose, cleanup, click, mount, q, qa, settle, typeInto } from '../../test/render';
import { makeSpace } from '../../test/factories';
import { must } from '../../utils/must';
import { addPerson, createTeam, loadPeople, setTeamMembers } from '../../utils/peopleStore';
import { AllTicketsPage } from './AllTicketsPage';

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 9, 10, 0, 0));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

let n = 300;
const t = (over: Partial<Issue> = {}) => ({ id: ++n, key: `AT-${n}`, title: `Ticket number ${n}`, status: 'todo', sprint: '2026-11', type: 'task', spaceId: 1, createdAt: new Date(2026, 10, 1), labels: [], ...over }) as unknown as Issue;
const SPACES = [makeSpace({ id: 1, name: 'Alpha' }), makeSpace({ id: 2, name: 'Beta' })];

function show(list: Issue[], withSprints = true) {
  const cb = { onIssueClick: vi.fn(), onOpenSprints: withSprints ? vi.fn() : undefined };
  mount(<AllTicketsPage spaces={SPACES} issues={list} {...cb} />);
  return cb;
}
const rows = () => qa('button[title^="Ticket number"], button[title^="Findme"], button[title^="Other"]');

describe('AllTicketsPage', () => {
  it('shows totals and groups tickets under their sprint, epics last', () => {
    show([t(), t({ sprint: '2026-10' }), t({ type: 'epic', title: 'Big epic' })]);
    const text = document.body.textContent ?? '';
    expect(text).toContain('3 tickets across 2 spaces');
    expect(text).toContain('November 2026 Sprint');
    expect(text).toContain('ACTIVE');
    expect(text).toContain('Epics (outside sprints)');
    expect(text.indexOf('November 2026 Sprint')).toBeLessThan(text.indexOf('October 2026 Sprint'));
    expect(text.indexOf('October 2026 Sprint')).toBeLessThan(text.indexOf('Epics (outside sprints)'));
  });

  it('counts carried-over tickets in the header', () => {
    show([t({ sprintHistory: ['2026-10'] } as Partial<Issue>), t()]);
    expect(document.body.textContent).toContain('1 carried over');
  });

  it('search narrows the list by key, title or label and says how many show', async () => {
    show([t({ title: 'Findme please' }), t({ labels: ['findme-label'] }), t({ title: 'Other' })]);
    await typeInto(q<HTMLInputElement>('input[placeholder^="Search"]'), 'findme');
    expect(document.body.textContent).toContain('Showing 2 of 2');
  });

  it('says so when no ticket matches the filters', async () => {
    show([t()]);
    await typeInto(q<HTMLInputElement>('input[placeholder^="Search"]'), 'zzz-nothing');
    expect(document.body.textContent).toContain('No tickets match these filters.');
  });

  it('filters by space, status and type', async () => {
    show([t({ spaceId: 1 }), t({ spaceId: 2, title: 'Other beta', status: 'done' }), t({ spaceId: 2, type: 'bug', title: 'Other bug' })]);
    await choose(q<HTMLSelectElement>('select[aria-label="Space"]'), '2');
    expect(document.body.textContent).toContain('Showing 2 of 2');
    await choose(q<HTMLSelectElement>('select[aria-label="Status"]'), 'done');
    expect(document.body.textContent).toContain('Showing 1 of 1');
    await choose(q<HTMLSelectElement>('select[aria-label="Status"]'), 'all');
    await choose(q<HTMLSelectElement>('select[aria-label="Type"]'), 'bug');
    expect(document.body.textContent).toContain('Showing 1 of 1');
  });

  it('marks the current sprint when it is the one filtered', async () => {
    show([t(), t({ sprint: '2026-10' })]);
    await choose(q<HTMLSelectElement>('select[aria-label="Sprint"]'), '2026-11');
    expect(document.body.textContent).toContain('Showing 1 of 1 (current sprint)');
  });

  it('turning grouping off lists one block with a sprint chip per row', async () => {
    show([t(), t({ sprint: '2026-10' })]);
    await click(q('input[type="checkbox"]:not([aria-label])'));
    expect(document.body.textContent).not.toContain('November 2026 Sprint');
    expect(qa('[title="November 2026 Sprint"], [title="October 2026 Sprint"]')).toHaveLength(2);
  });

  it('shows 100 tickets at first and loads more on request', async () => {
    show(Array.from({ length: 130 }, () => t()));
    expect(rows()).toHaveLength(100);
    await click(byText('button', 'Show 30 more'));
    expect(rows()).toHaveLength(130);
    expect(byText('button', /Show \d+ more/)).toBeUndefined();
  });

  it('a filter change starts again from the first page', async () => {
    show(Array.from({ length: 130 }, () => t()));
    await click(byText('button', 'Show 30 more'));
    await typeInto(q<HTMLInputElement>('input[placeholder^="Search"]'), 'Ticket');
    expect(rows()).toHaveLength(100);
  });

  it('opens a ticket on click and goes to sprint planning', async () => {
    const one = t({ title: 'Findme only' });
    const cb = show([one]);
    await click(q('button[title="Findme only"]'));
    expect(cb.onIssueClick).toHaveBeenCalledWith(one);
    await click(byText('button', /Sprint planning/));
    expect(must(cb.onOpenSprints)).toHaveBeenCalledTimes(1);
  });

  it('has no Sprint planning button when there is nowhere to go', () => {
    show([t()], false);
    expect(byText('button', /Sprint planning/)).toBeUndefined();
  });

  it('filters by a team from the people and teams, and by Unassigned', async () => {
    addPerson('Asha Rao', 'asha@example.com');
    createTeam('Platform');
    setTeamMembers(must(loadPeople().teams[0]).id, ['asha-rao']);
    show([t({ title: 'Findme asha', assignee: 'Asha Rao' }), t({ title: 'Other ben', assignee: 'Ben Cole' }), t({ title: 'Other nobody' })]);
    await click(q('[data-testid=filter-assignee]'));
    await settle();
    expect(qa('[aria-label="Assignee filter"] label').map(l => l.textContent?.trim())).toEqual(['Team: Platform', 'Asha Rao', 'Ben Cole', 'Unassigned']);
    await click(qa('[aria-label="Assignee filter"] input[type=checkbox]')[0]);
    expect(document.body.textContent).toContain('Showing 1 of 1');
    await click(qa('[aria-label="Assignee filter"] input[type=checkbox]')[3]);
    expect(document.body.textContent).toContain('Showing 2 of 2');
  });

  it('edge case: with no local people or teams (hosted) the Assignee options are the names on the tickets', async () => {
    show([t({ assignee: 'Ben Cole' }), t()]);
    await click(q('[data-testid=filter-assignee]'));
    await settle();
    expect(qa('[aria-label="Assignee filter"] label').map(l => l.textContent?.trim())).toEqual(['Ben Cole', 'Unassigned']);
  });
});
