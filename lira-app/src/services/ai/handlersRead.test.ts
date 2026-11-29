import { describe, expect, it } from 'vitest';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import { handleSpaceQuery, handleStatusQuery } from './handlersRead';
import type { AgentContext } from './context';

const space = { id: 1, key: 'AP', name: 'Atmos' } as Space;
const issue = (id: number, status: string, over: Partial<Issue> = {}) => ({ id, key: `AP-${id}`, title: `Ticket ${id}`, type: 'task', status, priority: 'high', spaceId: 1, ...over }) as Issue;

function context(issues: Issue[], goal: Record<string, unknown>): AgentContext {
  return { now: new Date(2026, 10, 1), allIssues: issues, allSpaces: [space], spacesMap: new Map([[1, space]]), refinedGoal: goal, refinedMetadata: undefined } as unknown as AgentContext;
}

describe('handleSpaceQuery', () => {
  it('answers nothing for another intent', async () => {
    expect(await handleSpaceQuery(context([], { intent: 'search' }))).toBeUndefined();
  });

  it('lists a status of one space, or says it is empty', async () => {
    const some = await handleSpaceQuery(context([issue(1, 'todo'), issue(2, 'done')], { intent: 'space_query', targetSpace: space, targetStatus: 'todo' }));
    expect(some?.text).toContain('### **Atmos**: TODO (1 items)');
    expect(some?.text).toContain('**AP-1** [task]: **Ticket 1** (Priority: `high` | Assignee: Unassigned)');
    expect(some?.suggestedActions?.[1]).toBe('Tell me about AP-1');
    const none = await handleSpaceQuery(context([issue(2, 'done')], { intent: 'space_query', targetSpace: space, targetStatus: 'todo' }));
    expect(none?.text).toContain('**0 tickets** in **TODO**');
    expect(none?.text).toContain('Total tickets in this space: **1**');
  });

  it('shows the overview table with a row per column, blocked tickets flagged, and a sample', async () => {
    const reply = await handleSpaceQuery(context([issue(1, 'backlog'), issue(2, 'inprogress', { blocked: true })], { intent: 'space_query', targetSpace: space }));
    const text = reply?.text ?? '';
    expect(text).toContain('| **Backlog** | 1 | `AP-1` |');
    expect(text).toContain('| **Blocked (flagged)** | 1 | `AP-2` |');
    expect(text).toContain('| **Done** | 0 | None |\n\n**Sample tickets in this space:**');
    expect(reply?.actionTaken?.details).toBe('Atmos summary');
  });
});

describe('handleStatusQuery', () => {
  it('lists what is in progress, with the space, priority and assignee', async () => {
    const reply = await handleStatusQuery(context([issue(1, 'inprogress', { assignee: 'Asha' })], { intent: 'status_query' }));
    expect(reply?.text).toContain('Currently In Progress Across All Spaces (1 items)');
    expect(reply?.text).toContain('- **AP-1** [Atmos]: **Ticket 1** (Priority: `high` | Assignee: Asha)');
  });

  it('says nothing is in progress when so', async () => {
    const reply = await handleStatusQuery(context([issue(1, 'todo')], { intent: 'status_query' }));
    expect(reply?.text).toContain('**0 tasks in progress**');
  });

  it('shows the first ten of a long list and counts the rest, each status in its own words', async () => {
    const many = Array.from({ length: 12 }, (_, i) => issue(i + 1, 'todo'));
    const todo = await handleStatusQuery(context(many, { intent: 'status_query', targetStatus: 'todo' }));
    expect(todo?.text).toContain('Items in To Do Across All Spaces (12 items)');
    expect(todo?.text).toContain('- *...and 2 more items in To Do.*');
    expect(todo?.text?.match(/- \*\*AP-/g)).toHaveLength(10);
    const done = await handleStatusQuery(context([issue(1, 'done')], { intent: 'status_query', targetStatus: 'done' }));
    expect(done?.text).toContain('Completed Deliverables (1 items in Done)');
    expect(done?.text).toContain('- **AP-1** [Atmos]: **Ticket 1**');
    expect(done?.text).not.toContain('Priority');
    const backlog = await handleStatusQuery(context([issue(1, 'backlog')], { intent: 'status_query', targetStatus: 'backlog' }));
    expect(backlog?.text).toContain('(Priority: `high`)');
    expect(backlog?.suggestedActions).toEqual(['What is in To Do?', 'What is in progress?']);
  });

  it('answers nothing for another intent or an unknown status', async () => {
    expect(await handleStatusQuery(context([], { intent: 'search' }))).toBeUndefined();
    expect(await handleStatusQuery(context([], { intent: 'status_query', targetStatus: 'review' }))).toBeUndefined();
  });
});
