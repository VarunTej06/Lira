import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeIssue, makeSpace } from '../../test/factories';
import { isServerWrite } from './vivaRoute';

const store = vi.hoisted(() => ({ issues: [] as unknown[] }));
vi.mock('../../db/db', () => ({ db: { issues: { toArray: async () => store.issues } } }));

const space = makeSpace({ id: 1, key: 'PROJ', name: 'Project' });
beforeEach(() => { store.issues = [makeIssue({ key: 'PROJ-1', spaceId: 1, status: 'todo', title: 'Fix login' })]; });

describe('isServerWrite', () => {
  it('sends a status move, a new ticket and a subtask breakdown to the server', async () => {
    expect(await isServerWrite('move PROJ-1 to done', space, [space])).toBe(true);
    expect(await isServerWrite('create a task "Review sprint goals" in Project', space, [space])).toBe(true);
    expect(await isServerWrite('break down PROJ-1 into subtasks', space, [space])).toBe(true);
  });

  it('keeps reads and the sprint and dashboard tools on their own path', async () => {
    for (const text of ['show the risk radar', 'write my standup', 'what is in progress?', 'tell me about PROJ-1', '', 'hello']) {
      expect(await isServerWrite(text, space, [space]), text).toBe(false);
    }
  });
});
