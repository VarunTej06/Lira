import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dnd = vi.hoisted(() => ({
  onDragEnd: undefined as undefined | ((r: unknown) => Promise<void>),
  onDragStart: undefined as undefined | (() => void),
  move: vi.fn(async () => {}),
  update: vi.fn(async () => {}),
  columns: [] as { id: string; issues: { id?: number }[]; wipLimit?: number; onAddIssue: (s: string) => void }[],
}));
vi.mock('@hello-pangea/dnd', () => ({
  DragDropContext: (p: { children: ReactNode; onDragEnd: (r: unknown) => Promise<void>; onDragStart: () => void }) => { dnd.onDragEnd = p.onDragEnd; dnd.onDragStart = p.onDragStart; return <div>{p.children}</div>; },
}));
vi.mock('./BoardColumn', () => ({
  BoardColumn: (p: { id: string; title: string; issues: { id?: number }[]; wipLimit?: number; onAddIssue: (s: string) => void }) => {
    dnd.columns.push(p);
    return <section data-testid={`col-${p.id}`}>{p.title}:{p.issues.map(i => i.id).join(',')}</section>;
  },
}));
vi.mock('../../hooks/useIssues', () => ({ moveIssue: dnd.move, updateIssue: dnd.update }));
const edition = vi.hoisted(() => ({ hosted: false }));
vi.mock('../../utils/edition', async importOriginal => ({ ...(await importOriginal<typeof import('../../utils/edition')>()), isHosted: () => edition.hosted }));

import { KanbanBoard } from './KanbanBoard';
import { makeIssue, makeSpace } from '../../test/factories';
import { act } from 'react';
import { cleanup, mount, q, settle } from '../../test/render';
import { appStorage } from '../../utils/appStorage';
import { must } from '../../utils/must';

const Observer = class { observe() {} unobserve() {} disconnect() {} };
beforeEach(() => { vi.stubGlobal('ResizeObserver', Observer); vi.stubGlobal('IntersectionObserver', Observer); dnd.move.mockClear(); dnd.update.mockClear(); dnd.columns = []; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); appStorage.remove('lira_wip_limits'); edition.hosted = false; });

const todoA = makeIssue({ id: 11, status: 'todo', rank: 100, priority: 'high', assignee: 'Ann Lee' });
const todoB = makeIssue({ id: 12, status: 'todo', rank: 200, priority: 'low' });
const done = makeIssue({ id: 13, status: 'done', rank: 300 });
const issues = [todoA, todoB, done];

const show = (props: Partial<React.ComponentProps<typeof KanbanBoard>> = {}) => {
  const onAddIssue = vi.fn();
  mount(<KanbanBoard issues={props.issues ?? issues} space={makeSpace()} searchQuery="" filterAssignee={false} onIssueClick={() => {}} onAddIssue={onAddIssue} {...props} />);
  return { onAddIssue };
};
const drop = (draggableId: string, to: string | null, index: number, from = 'todo', fromIndex = 0) =>
  act(async () => { await must(dnd.onDragEnd)({ draggableId, source: { droppableId: from, index: fromIndex }, destination: to === null ? null : { droppableId: to, index } }); });
const col = (id: string) => must(q(`[data-testid=col-${id}]`)).textContent;

describe('KanbanBoard dropping a card', () => {
  it('moves a card to the end of another status column with a rank after its last sibling', async () => {
    show();
    await drop('11', 'done', 1);
    expect(dnd.move).toHaveBeenCalledWith(11, 'done', 400);
  });

  it('shows the card in its new column at once, before the database catches up', async () => {
    dnd.move.mockImplementationOnce(() => new Promise(() => {}));
    show();
    await act(async () => { void must(dnd.onDragEnd)({ draggableId: '11', source: { droppableId: 'todo', index: 0 }, destination: { droppableId: 'done', index: 1 } }); });
    expect(col('done')).toContain('11');
    expect(col('todo')).not.toContain('11');
  });

  it('puts the card back when saving fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    dnd.move.mockRejectedValueOnce(new Error('db down'));
    show();
    await drop('11', 'done', 1);
    expect(col('todo')).toContain('11');
    expect(col('done')).not.toContain('11');
  });

  it('does nothing when dropped outside a column, on the same spot, or with a bad id', async () => {
    show();
    await drop('11', null, 0);
    await drop('11', 'todo', 0, 'todo', 0);
    await drop('nope', 'done', 0);
    expect(dnd.move).not.toHaveBeenCalled();
    expect(dnd.update).not.toHaveBeenCalled();
  });

  it('a card dragged within a column is re-ranked among the others', async () => {
    show();
    await drop('11', 'todo', 1, 'todo', 0);
    expect(dnd.move).toHaveBeenCalledWith(11, 'todo', 300);
  });

  it('dropping on a priority column changes the priority', async () => {
    show({ groupBy: 'priority' });
    await drop('11', 'low', 0, 'high');
    expect(dnd.update).toHaveBeenCalledWith(11, { priority: 'low' });
  });

  it('dropping on an assignee column assigns the person with their initials, or clears the assignee', async () => {
    show({ groupBy: 'assignee' });
    await drop('12', 'Ann Lee', 0, 'Unassigned');
    expect(dnd.update).toHaveBeenLastCalledWith(12, { assignee: 'Ann Lee', assigneeInitials: 'AL' });
    await drop('11', 'Unassigned', 0, 'Ann Lee');
    expect(dnd.update).toHaveBeenLastCalledWith(11, { assignee: undefined, assigneeInitials: undefined });
  });

  it('knows the owner by his short initials', async () => {
    show({ groupBy: 'assignee' });
    await drop('12', 'Varun Tej', 0, 'Unassigned');
    expect(dnd.update).toHaveBeenLastCalledWith(12, { assignee: 'Varun Tej', assigneeInitials: 'VT' });
  });

  it('dropping on an epic column sets the epic, and dropping on No epic clears it', async () => {
    const epic = makeIssue({ id: 40, type: 'epic', title: 'Epic' });
    show({ groupBy: 'epic', issues: [epic, todoA] });
    await drop('11', 'epic-40', 0, 'no-epic');
    expect(dnd.update).toHaveBeenLastCalledWith(11, { epicId: 40 });
    await drop('11', 'no-epic', 0, 'epic-40');
    expect(dnd.update).toHaveBeenLastCalledWith(11, { epicId: undefined });
  });

  it('starting a drag does not break the board', async () => {
    show();
    await act(async () => { must(dnd.onDragStart)(); });
    await settle(5);
    expect(col('todo')).toContain('11');
  });
});

describe('KanbanBoard columns', () => {
  it('a new ticket from a status column keeps that status, from any other grouping it starts as To Do', () => {
    const { onAddIssue } = show();
    must(dnd.columns.find(c => c.id === 'inprogress')).onAddIssue('inprogress');
    expect(onAddIssue).toHaveBeenLastCalledWith('inprogress');
    cleanup();
    dnd.columns = [];
    const other = show({ groupBy: 'priority' });
    must(dnd.columns[0]).onAddIssue('anything');
    expect(other.onAddIssue).toHaveBeenLastCalledWith('todo');
  });

  it('passes the saved limit of a column to it', () => {
    appStorage.set('lira_wip_limits', '{"todo":1}');
    show();
    expect(must(dnd.columns.find(c => c.id === 'todo')).wipLimit).toBe(1);
    expect(must(dnd.columns.find(c => c.id === 'done')).wipLimit).toBeUndefined();
  });

  it('shows only the tickets that match the search', () => {
    show({ searchQuery: 'zzzz-no-match' });
    expect(col('todo')).not.toContain('11');
  });
});

describe('KanbanBoard status steps in the hosted edition', () => {
  beforeEach(() => { edition.hosted = true; });

  it('refuses a drop more than one column away for a person who edits the space, and says why', async () => {
    show({ space: makeSpace({ myLevel: 'edit' }) });
    await drop('11', 'done', 1);
    expect(dnd.move).not.toHaveBeenCalled();
    expect(col('todo')).toContain('11');
    expect(must(q('[role="status"]')).textContent).toBe('Move one step at a time');
  });

  it('takes a drop one column away, and any drop from a person who manages the space', async () => {
    show({ space: makeSpace({ myLevel: 'edit' }) });
    await drop('11', 'inprogress', 0);
    expect(dnd.move).toHaveBeenCalledWith(11, 'inprogress', expect.any(Number));
    cleanup(); dnd.move.mockClear();
    show({ space: makeSpace({ myLevel: 'manage' }) });
    await drop('11', 'done', 1);
    expect(dnd.move).toHaveBeenCalledWith(11, 'done', 400);
  });
});
