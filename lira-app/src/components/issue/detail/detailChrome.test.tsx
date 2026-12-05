import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { byText, choose, cleanup, click, mount, press, q, qa, typeInto, wait } from '../../../test/render';
import { must } from '../../../utils/must';
import { makeIssue } from '../../../test/factories';
import type { Issue } from '../../../types/issue';

const hosted = vi.hoisted(() => ({ on: false, spaces: [] as { id: number; myLevel: string }[] }));
vi.mock('../../../utils/edition', async importOriginal => ({ ...(await importOriginal<typeof import('../../../utils/edition')>()), isHosted: () => hosted.on }));
vi.mock('../../../hooks/useSpaces', () => ({ useSpaces: () => hosted.spaces }));
vi.mock('../AssigneeSelect', () => ({ AssigneeSelect: ({ assignee }: { assignee?: string }) => <span data-testid="assignee">{assignee ?? 'nobody'}</span> }));
vi.mock('./BlockedToggle', () => ({ BlockedToggle: ({ blocked, onChange }: { blocked: boolean; onChange: (ids: number[]) => void }) => <button type="button" data-testid="blocked" onClick={() => onChange([7])}>{blocked ? 'blocked' : 'free'}</button> }));
vi.mock('../../common/DatePicker', () => ({ DatePicker: ({ value, onChange, 'aria-label': label }: { value: string; onChange: (v: string) => void; 'aria-label'?: string }) => <input aria-label={label} value={value} onChange={e => onChange(e.target.value)} /> }));
vi.mock('../../common/Dropdown', () => ({
  SelectDropdown: ({ value, options, onChange }: { value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) => (
    <select data-testid={`select-${options[0].label}`} value={value} onChange={e => onChange(e.target.value)}>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
  ),
}));

import { IssueHeader } from './IssueHeader';
import { IssueSidebar } from './IssueSidebar';
import { useDetailMenus } from './useDetailMenus';
import { lookFor } from './ticketDraft';
import { TimeTracking, ActivityBox } from './sidebarParts';
import type { IssueDetailState } from './useIssueDetail';

afterEach(() => { cleanup(); hosted.on = false; hosted.spaces = []; });

const parent = makeIssue({ type: 'epic', key: 'EP-1', title: 'Big' });

function build(local: Issue, over: Record<string, unknown> = {}) {
  const h = {
    onClose: vi.fn(), onNavigateToIssue: vi.fn(), handleTypeChange: vi.fn(), setShowDeleteConfirm: vi.fn(), patch: vi.fn(), handleSaveChanges: vi.fn(),
    handleParentChange: vi.fn(), handleBlockedChange: vi.fn(),
  };
  return { h, state: (menus: ReturnType<typeof useDetailMenus>) => ({ local, ...lookFor(local), ...menus, ...h, resolvedParent: null, eligibleParents: [], blockers: [], blocking: [], dirty: false, ...over }) as unknown as IssueDetailState };
}

function Header({ local, over, h }: { local: Issue; over: Record<string, unknown>; h: Record<string, unknown> }) {
  const menus = useDetailMenus();
  const { state } = build(local, over);
  return <IssueHeader {...state(menus)} {...h} setShowDeleteConfirm={menus.setShowDeleteConfirm} />;
}
function Sidebar({ local, over }: { local: Issue; over: Record<string, unknown> }) {
  const menus = useDetailMenus();
  return <IssueSidebar {...build(local, over).state(menus)} />;
}

function showHeader(local: Issue = makeIssue({ type: 'task', watchers: ['a', 'b'] }), over: Record<string, unknown> = {}) {
  const { h } = build(local, over);
  mount(<Header local={local} over={over} h={h} />);
  return h;
}
function showSidebar(local: Issue, over: Record<string, unknown> = {}) {
  const { h } = build(local, over);
  const patch = h.patch;
  mount(<Sidebar local={local} over={{ ...h, ...over }} />);
  return { ...h, patch };
}

describe('IssueHeader', () => {
  it('shows the type, key and number of watchers', () => {
    const local = makeIssue({ type: 'bug', key: 'AAA-9', watchers: ['a', 'b'] });
    showHeader(local);
    expect(document.body.textContent).toContain('AAA-9');
    expect(document.body.textContent).toContain('Bug');
    expect(document.body.textContent).toContain('2');
  });

  it('shows a breadcrumb to the parent that opens it', async () => {
    const local = makeIssue({ type: 'task', parentId: parent.id });
    const h = showHeader(local, { resolvedParent: parent });
    await click(byText('button', /EP-1/));
    expect(h.onNavigateToIssue).toHaveBeenCalledWith(parent);
  });

  it('has no breadcrumb for a ticket without a parent', () => {
    showHeader();
    expect(byText('button', /EP-1/)).toBeUndefined();
  });

  it('the type chip opens a menu and choosing a type converts the ticket and closes the menu', async () => {
    const h = showHeader(makeIssue({ type: 'task' }));
    await click(q('button[title="Click to convert/change issue type"]'));
    expect(document.body.textContent).toContain('Change Issue Type');
    await click(byText('button', /Bug/));
    expect(h.handleTypeChange).toHaveBeenCalledWith('bug');
    expect(document.body.textContent).not.toContain('Change Issue Type');
  });

  it('a click outside closes an open menu', async () => {
    showHeader();
    await click(q('button[title="Click to convert/change issue type"]'));
    await act(async () => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); await wait(0); });
    expect(document.body.textContent).not.toContain('Change Issue Type');
  });

  it('Delete issue in the more menu asks for confirmation, and Close closes', async () => {
    const h = showHeader();
    await click(q('button[aria-label="More actions"]'));
    await click(byText('button', /Delete issue/));
    expect(document.body.textContent).not.toContain('Delete issue');
    await click(q('button[aria-label="Close"]'));
    expect(h.onClose).toHaveBeenCalledTimes(1);
  });
});

describe('IssueSidebar', () => {
  const base = () => makeIssue({ type: 'task', status: 'todo', priority: 'medium', labels: ['alpha', 'inh'], inheritedLabels: ['inh'], reporter: 'Rae', reporterInitials: 'RA' });

  it('shows the reporter and marks inherited labels as not removable', () => {
    showSidebar(base());
    expect(document.body.textContent).toContain('Rae');
    expect(q('[data-inherited]')?.textContent).toBe('inh');
    expect(q('button[aria-label="Remove inh"]')).toBeNull();
    expect(q('button[aria-label="Remove alpha"]')).not.toBeNull();
  });

  it('removing a label keeps the others', async () => {
    const h = showSidebar(base());
    await click(q('button[aria-label="Remove alpha"]'));
    expect(h.patch).toHaveBeenCalledWith({ labels: ['inh'] });
  });

  it('adding labels, changing priority, type and dates patch the ticket', async () => {
    const h = showSidebar(base());
    await click(byText('button', /Add label|\+/));
    await typeInto(q<HTMLInputElement>('input[aria-label="Add a label"]'), 'beta');
    await press('Enter', must(q('input[aria-label="Add a label"]')));
    expect(h.patch).toHaveBeenCalledWith({ labels: expect.arrayContaining(['alpha', 'beta']) });
    await choose(q<HTMLSelectElement>('[data-testid="select-Highest"]'), 'high');
    expect(h.patch).toHaveBeenCalledWith({ priority: 'high' });
    await choose(q<HTMLSelectElement>('[data-testid="select-Epic"]'), 'bug');
    expect(h.handleTypeChange).toHaveBeenCalledWith('bug');
    await typeInto(q<HTMLInputElement>('input[aria-label="Due date"]'), '2026-12-05');
    expect(h.patch).toHaveBeenCalledWith({ dueDate: new Date('2026-12-05T12:00:00') });
    await typeInto(q<HTMLInputElement>('input[aria-label="Start date"]'), '2026-12-01');
    expect(h.patch).toHaveBeenCalledWith({ startDate: new Date('2026-12-01T12:00:00') });
  });

  it('story points: a number is kept, an empty box clears it', async () => {
    const h = showSidebar(base());
    const box = must(q<HTMLInputElement>('input[type="number"]'));
    await typeInto(box, '5');
    expect(h.patch).toHaveBeenCalledWith({ storyPoints: 5 });
    await typeInto(box, '-3');
    expect(h.patch).toHaveBeenCalledWith({ storyPoints: 0 });
  });

  it('the status menu changes the status', async () => {
    const h = showSidebar(base());
    await click(qa('button').find(b => b.textContent?.includes('To Do') || b.textContent?.toLowerCase().includes('to do')));
    const options = qa('button.w-full.text-left');
    await click(options[options.length - 1]);
    expect(h.patch).toHaveBeenCalledWith({ status: expect.any(String) });
  });

  it('the blocked switch passes the chosen tickets on', async () => {
    const h = showSidebar(base());
    await click(q('[data-testid="blocked"]'));
    expect(h.handleBlockedChange).toHaveBeenCalledWith([7]);
  });

  it('an epic has no parent to pick; a task lists the eligible parents and can go to its parent', async () => {
    showSidebar(makeIssue({ type: 'epic' }));
    expect(document.body.textContent).toContain('Epics are top-level hierarchy containers');
    cleanup();
    const h = showSidebar(makeIssue({ type: 'task', parentId: parent.id }), { eligibleParents: [parent], resolvedParent: parent });
    const select = must(q<HTMLSelectElement>('select[title^="Select parent"]'));
    expect(select.textContent).toContain('[EP-1] Big (epic)');
    await choose(select, '');
    expect(h.handleParentChange).toHaveBeenCalledWith(undefined);
    await click(q('button[aria-label="Go to parent EP-1"]'));
    expect(h.onNavigateToIssue).toHaveBeenCalledWith(parent);
  });

  it('shows the unsaved note only when dirty, and Save changes saves', async () => {
    const h = showSidebar(base(), { dirty: true });
    expect(q('[data-testid="unsaved-note"]')).not.toBeNull();
    await click(byText('button', /Save changes/));
    expect(h.handleSaveChanges).toHaveBeenCalledTimes(1);
    cleanup();
    showSidebar(base());
    expect(q('[data-testid="unsaved-note"]')).toBeNull();
  });

  it('shows time tracking and category only when the ticket has them', () => {
    showSidebar(makeIssue({ timeEstimate: 120, timeLogged: 60, category: '' }));
    expect(document.body.textContent).toContain('logged');
    expect(document.body.textContent).toContain('Add option');
    cleanup();
    showSidebar(makeIssue());
    expect(document.body.textContent).not.toContain('Time tracking');
    expect(document.body.textContent).not.toContain('Category');
  });
});

describe('the status menu in the hosted edition', () => {
  const ticket = () => makeIssue({ spaceId: 1, status: 'todo' });
  const option = (label: string) => must(qa<HTMLButtonElement>('button').find(b => b.textContent === label));

  it('turns off the statuses more than one step from the saved one for a person who edits the space, and says why', async () => {
    hosted.on = true; hosted.spaces = [{ id: 1, myLevel: 'edit' }];
    const local = ticket();
    const h = showSidebar(local, { issue: local });
    await click(q('button[aria-haspopup="true"]'));
    expect(option('Done').disabled).toBe(true);
    expect(option('Done').title).toContain('Move one step at a time');
    expect([option('Backlog').disabled, option('In Progress').disabled]).toEqual([false, false]);
    await click(option('Done'));
    expect(h.patch).not.toHaveBeenCalled();
  });

  it('offers every status to a person who manages the space', async () => {
    hosted.on = true; hosted.spaces = [{ id: 1, myLevel: 'manage' }];
    const local = ticket();
    showSidebar(local, { issue: local });
    await click(q('button[aria-haspopup="true"]'));
    expect(['Backlog', 'To Do', 'In Progress', 'Done'].map(l => option(l).disabled)).toEqual([false, false, false, false]);
  });
});

describe('sidebar parts', () => {
  it('TimeTracking caps the bar at 100% and survives a zero estimate', () => {
    mount(<TimeTracking logged={300} estimate={60} />);
    expect(must(q<HTMLElement>('.bg-lira-blue')).style.width).toBe('100%');
    cleanup();
    mount(<TimeTracking />);
    expect(must(q<HTMLElement>('.bg-lira-blue')).style.width).toBe('0%');
  });

  it('ActivityBox shows resolved and epic lines only when present', () => {
    mount(<ActivityBox local={makeIssue({ resolvedAt: new Date('2026-11-05T09:00:00'), epicLink: 'EP-1' })} />);
    expect(document.body.textContent).toContain('Resolved');
    expect(document.body.textContent).toContain('EP-1');
    cleanup();
    mount(<ActivityBox local={makeIssue()} />);
    expect(document.body.textContent).not.toContain('Resolved');
    expect(document.body.textContent).not.toContain('Epic');
  });
});
