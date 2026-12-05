import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { byText, click, cleanup, mount, q, qa } from '../../test/render';
import { makeIssue, makeSpace } from '../../test/factories';
import { CapacityView } from './CapacityView';
import { KanbanBoard } from './KanbanBoard';
import { SummaryView } from './SummaryView';
import { addPerson, createTeam, loadPeople, setTeamMembers } from '../../utils/peopleStore';
import { must } from '../../utils/must';

const Observer = class { observe() {} unobserve() {} disconnect() {} };
beforeEach(() => { vi.stubGlobal('ResizeObserver', Observer); vi.stubGlobal('IntersectionObserver', Observer); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const noop = () => undefined;

describe('Summary view', () => {
  it('shows the space name, the panels and the high-priority tickets', () => {
    const epic = makeIssue({ type: 'epic', title: 'Epic one' });
    const issues = [epic, makeIssue({ parentId: epic.id, status: 'done', labels: ['api'] }), makeIssue({ priority: 'highest', title: 'Fix login' })];
    mount(<SummaryView issues={issues} space={makeSpace({ name: 'Certifications' })} onIssueClick={noop} />);
    const text = document.body.textContent ?? '';
    for (const word of ['Certifications', 'Status Breakdown', 'Priority Distribution', 'Epic & Initiative Milestones', 'Epic one', 'Fix login', '#api']) expect(text).toContain(word);
  });

  it('edge case: says so when there are no high-priority tickets or labels, and hides the epic panel', () => {
    mount(<SummaryView issues={[]} space={undefined} onIssueClick={noop} />);
    const text = document.body.textContent ?? '';
    expect(text).toContain('Workspace');
    expect(text).toContain('No open high-priority issues! All clear.');
    expect(text).toContain('No labels tagged yet on issues.');
    expect(text).not.toContain('Epic & Initiative Milestones');
  });

  it('opens a ticket from the high-priority list', async () => {
    const onIssueClick = vi.fn();
    const urgent = makeIssue({ priority: 'high', title: 'Urgent one' });
    mount(<SummaryView issues={[urgent]} space={undefined} onIssueClick={onIssueClick} />);
    await click(byText('span', 'Urgent one')?.closest('[role="button"]'));
    expect(onIssueClick).toHaveBeenCalledWith(urgent);
  });
});

describe('Kanban board', () => {
  const epic = makeIssue({ type: 'epic', title: 'Epic one', status: 'inprogress' });
  const issues = [
    epic,
    makeIssue({ parentId: epic.id, title: 'Child', labels: ['a', 'b', 'c', 'd'], priority: 'high' }),
    makeIssue({ blocked: true, title: 'Stuck', status: 'inprogress' }),
    makeIssue({ status: 'done', title: 'Finished' }),
  ];
  const board = () => mount(<KanbanBoard issues={issues} space={makeSpace()} searchQuery="" filterAssignee={false} onIssueClick={noop} onAddIssue={noop} />);

  it('puts each ticket in its column, with the blocked tag and the label overflow', () => {
    board();
    const text = document.body.textContent ?? '';
    for (const word of ['Stuck', 'Finished', 'Child', 'Blocked', '+1']) expect(text).toContain(word);
    expect(q('[data-testid="blocked-badge"]')).not.toBeNull();
  });

  it('opens the card menu on a card and offers to link it to a parent', async () => {
    board();
    const menuButton = qa<HTMLButtonElement>('button[title="Card actions"]').find(b => b.closest('[data-rfd-draggable-id]')?.textContent?.includes('Stuck'));
    await click(menuButton);
    expect(q('[role="menu"]')).not.toBeNull();
    await click(byText('button', /Link to parent/));
    expect(document.body.textContent).toContain('Select Parent');
  });

  it('opens the parent menu from the pill under a child card', async () => {
    board();
    await click(q('button[title^="Parent:"]'));
    expect(document.body.textContent).toContain('Unlink parent');
  });

  it('adds a ticket from the Add button of a column', async () => {
    const onAddIssue = vi.fn();
    mount(<KanbanBoard issues={issues} space={makeSpace()} searchQuery="" filterAssignee={false} onIssueClick={noop} onAddIssue={onAddIssue} />);
    await click(q('button[aria-label^="Add issue to"]'));
    expect(onAddIssue).toHaveBeenCalledTimes(1);
  });

  it('says on the Add button of In Progress and Done that a new ticket starts in To Do', () => {
    mount(<KanbanBoard issues={issues} space={makeSpace()} searchQuery="" filterAssignee={false} onIssueClick={noop} onAddIssue={noop} />);
    const labels = qa<HTMLButtonElement>('button[aria-label^="Add issue"]').map(b => b.getAttribute('aria-label'));
    expect(labels).toEqual(['Add issue to Backlog', 'Add issue to To Do', 'Add issue (new tickets start in To Do)', 'Add issue (new tickets start in To Do)']);
  });
});

describe('Capacity view', () => {
  const issues = [
    makeIssue({ assignee: 'Asha Rao', assigneeInitials: 'AR', status: 'inprogress', title: 'Doing A' }),
    makeIssue({ assignee: 'Asha Rao', assigneeInitials: 'AR', status: 'done' }),
    makeIssue({ assignee: 'Ben Cole', assigneeInitials: 'BC', status: 'backlog' }),
  ];

  it('groups by person with their stage counters and active tickets', () => {
    mount(<CapacityView issues={issues} space={makeSpace()} groupBy="assignee" />);
    const text = document.body.textContent ?? '';
    for (const word of ['Asha Rao', 'Ben Cole', 'Sprint Delivery Progress', 'Active In Progress (1)', 'Doing A', 'No active tickets in progress.']) expect(text).toContain(word);
    expect(qa('.grid-cols-5 > div')).toHaveLength(10);
  });

  it('shows the person cards only when grouping by assignee', () => {
    mount(<CapacityView issues={issues} space={makeSpace()} groupBy="status" />);
    expect(document.body.textContent).not.toContain('Sprint Delivery Progress');
  });

  it('has no person or team choice when there are no teams (hosted)', () => {
    mount(<CapacityView issues={issues} space={makeSpace()} groupBy="assignee" />);
    expect(q('[data-testid="assignee-view"]')).toBeNull();
  });

  it('groups by team when asked, with a person in two teams in both and the rest under No team', async () => {
    localStorage.clear();
    addPerson('Asha Rao', 'asha@example.com');
    createTeam('Platform');
    createTeam('Design');
    for (const team of loadPeople().teams) setTeamMembers(team.id, ['asha-rao']);
    mount(<CapacityView issues={issues} space={makeSpace()} groupBy="assignee" />);
    expect(document.body.textContent).toContain('Ben Cole');
    await click(q('input[name="assignee-view"][value="team"]'));
    const headings = qa('h3').map(h => h.textContent);
    expect(headings).toEqual(['Platform', 'Design', 'No team']);
    expect(must(q('[data-testid="assignee-view"]')).querySelectorAll('input:checked')).toHaveLength(1);
    localStorage.clear();
  });
});
