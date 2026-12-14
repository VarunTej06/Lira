import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeIssue, makeSpace } from '../../test/factories';
import { goesToServer } from './vivaRoute';

const store = vi.hoisted(() => ({ issues: [] as unknown[] }));
vi.mock('../../db/db', () => ({ db: { issues: { toArray: async () => store.issues } } }));

const space = makeSpace({ id: 1, key: 'PROJ', name: 'Project' });
beforeEach(() => { store.issues = [makeIssue({ key: 'PROJ-1', spaceId: 1, status: 'todo', title: 'Fix login' })]; });

describe('goesToServer', () => {
  it('sends a status move, a new ticket and a subtask breakdown to the server', async () => {
    expect(await goesToServer('move PROJ-1 to done', space, [space])).toBe(true);
    expect(await goesToServer('create a task "Review sprint goals" in Project', space, [space])).toBe(true);
    expect(await goesToServer('break down PROJ-1 into subtasks', space, [space])).toBe(true);
  });

  it('sends free text, including an empty message and a greeting, to the server too', async () => {
    for (const text of ['hello', '', 'good morning', 'thank you', 'what can you do for me?']) {
      expect(await goesToServer(text, space, [space]), text).toBe(true);
    }
  });

  it('keeps the answers built from exact numbers in the browser', async () => {
    for (const text of ['what is in progress?', 'tell me about PROJ-1', 'show all epics', 'search login', 'show the risk radar', 'write my standup', 'summarise the sprint', 'plan next sprint from my backlog', 'build a dashboard of blocked work']) {
      expect(await goesToServer(text, space, [space]), text).toBe(false);
    }
  });
});
