import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import type { Issue } from '../../types/issue';
import { byText, cleanup, click, mount, q, qa } from '../../test/render';
import { makeSpace } from '../../test/factories';
import { must } from '../../utils/must';
import { SprintTicketBox } from './SprintTicketBox';
import { EMPTY_FILTER, type SprintFilterValue } from './sprintFilterDefaults';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 9, 10, 0, 0));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

let n = 700;
const t = (status: string, over: Partial<Issue> = {}) => ({ id: ++n, key: `TB-${n}`, title: `Box ${n}`, status, sprint: '2026-11', type: 'task', spaceId: 1, ...over }) as unknown as Issue;
const SPACES = [makeSpace({ id: 1, name: 'Alpha' }), makeSpace({ id: 2, name: 'Beta' })];
const BY_ID = new Map(SPACES.map(s => [must(s.id), s]));

/** Holds the selection and the filter the way the sprint page does. */
function Harness({ list, scope = 'all', phase = 'active', onIssueClick, initial = EMPTY_FILTER }: { list: Issue[]; scope?: 'all' | number; phase?: string; onIssueClick: (i: Issue) => void; initial?: SprintFilterValue }) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState(initial);
  const [collapsed, setCollapsed] = useState(false);
  return (
    <>
      <span data-testid="picked">{[...selected].sort().join(',')}</span>
      <SprintTicketBox sprint="2026-11" scope={scope} keys={['2026-11']} list={list} phase={phase} filterSpaces={SPACES} spaceById={BY_ID}
        filter={filter} onFilterChange={setFilter} selected={selected} setSelected={setSelected} collapsed={collapsed} onToggleCollapsed={() => setCollapsed(c => !c)} onIssueClick={onIssueClick} />
    </>
  );
}
function show(list: Issue[], over: Partial<Parameters<typeof Harness>[0]> = {}) {
  const onIssueClick = vi.fn();
  mount(<Harness list={list} onIssueClick={onIssueClick} {...over} />);
  return onIssueClick;
}
const picked = () => q('[data-testid="picked"]')?.textContent;
const selectAll = () => must(q<HTMLInputElement>('[data-testid="select-all"]'));

describe('SprintTicketBox', () => {
  it('an empty sprint says so, and suggests creating tickets unless it is over', () => {
    show([]);
    expect(document.body.textContent).toContain('No tickets in November 2026 Sprint.');
    expect(document.body.textContent).toContain('Create one');
    cleanup();
    show([], { scope: 1, phase: 'past' });
    expect(document.body.textContent).toContain('for this space');
    expect(document.body.textContent).not.toContain('Create one');
  });

  it('lists tickets in progress first and titles the box All tickets', () => {
    show([t('done', { title: 'D' }), t('inprogress', { title: 'P' }), t('todo', { title: 'T' })]);
    expect(q('[data-testid="ticket-box-title"]')?.textContent).toBe('All tickets');
    expect(qa('button[title]').filter(b => ['P', 'T', 'D'].includes(b.title)).map(b => b.title)).toEqual(['P', 'T', 'D']);
  });

  it('a ticket opens on click', async () => {
    const one = t('todo', { title: 'Open me' });
    const onIssueClick = show([one]);
    await click(q('button[title="Open me"]'));
    expect(onIssueClick).toHaveBeenCalledWith(one);
  });

  it('select all ticks every shown ticket, half-ticks for some, and unticks again', async () => {
    const [a, b] = [t('todo'), t('todo')];
    show([a, b]);
    await click(q(`input[aria-label="Select ${a.key}"]`));
    expect(picked()).toBe(String(a.id));
    expect(selectAll().indeterminate).toBe(true);
    await click(selectAll());
    expect(picked()).toBe([a.id, b.id].sort().join(','));
    expect(selectAll().getAttribute('aria-label')).toBe('Deselect all tickets');
    await click(selectAll());
    expect(picked()).toBe('');
  });

  it('can be folded away and shown again', async () => {
    show([t('todo', { title: 'Folded' })]);
    await click(q('button[aria-label="Hide the tickets"]'));
    expect(q('button[title="Folded"]')).toBeNull();
    await click(q('button[aria-label="Show the tickets"]'));
    expect(q('button[title="Folded"]')).not.toBeNull();
  });

  it('a status filter shows how many match, retitles the box and notes that done tickets stay', () => {
    show([t('done'), t('todo'), t('todo')], { initial: { statuses: ['done'], spaceIds: [] } });
    expect(q('[data-testid="filter-count"]')?.textContent).toBe('1 of 3');
    expect(q('[data-testid="ticket-box-title"]')?.textContent).toBe('Done');
    expect(document.body.textContent).toContain('stays in this sprint when it closes');
  });

  it('a filter that matches nothing says so and leaves nothing to select', () => {
    show([t('todo')], { initial: { statuses: ['done'], spaceIds: [] } });
    expect(document.body.textContent).toContain('No tickets match this filter.');
    expect(selectAll().disabled).toBe(true);
  });

  it('clearing the filter brings every ticket back', async () => {
    show([t('done'), t('todo')], { initial: { statuses: ['done'], spaceIds: [] } });
    await click(byText('button', /Clear filter/));
    expect(q('[data-testid="filter-count"]')?.textContent).toBe('2');
  });
});
