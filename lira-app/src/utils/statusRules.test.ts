import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeSpace } from '../test/factories';
import { canMoveStatus, startStatus } from './statusRules';

const edition = vi.hoisted(() => ({ hosted: true }));
vi.mock('./edition', () => ({ isHosted: () => edition.hosted }));
afterEach(() => { edition.hosted = true; });

const edit = makeSpace({ myLevel: 'edit' });
const manage = makeSpace({ myLevel: 'manage' });

describe('which status moves the hosted edition allows', () => {
  // [space, from, to, allowed]
  const cases: [string, ReturnType<typeof makeSpace>, string, string, boolean][] = [
    ['edit one step forward', edit, 'todo', 'inprogress', true],
    ['edit one step back', edit, 'inprogress', 'todo', true],
    ['edit reopens Done', edit, 'done', 'inprogress', true],
    ['edit leaves it alone', edit, 'done', 'done', true],
    ['edit jumps two', edit, 'todo', 'done', false],
    ['edit jumps back three', edit, 'done', 'backlog', false],
    ['manage jumps', manage, 'backlog', 'done', true],
    ['an old unknown status moves anywhere', edit, 'shipped', 'done', true],
  ];
  it.each(cases)('%s', (_name, space, from, to, allowed) => {
    expect(canMoveStatus(space, from, to)).toBe(allowed);
  });

  it('refuses an unknown target and a space whose level is not known yet', () => {
    expect(canMoveStatus(manage, 'todo', 'shipped')).toBe(false);
    expect(canMoveStatus(undefined, 'todo', 'done')).toBe(false);
    expect(canMoveStatus(undefined, 'todo', 'inprogress')).toBe(true);
  });

  it('has no limit in the local edition', () => {
    edition.hosted = false;
    expect(canMoveStatus(edit, 'backlog', 'done')).toBe(true);
    expect(canMoveStatus(undefined, 'done', 'backlog')).toBe(true);
  });
});

describe('where a new ticket may start', () => {
  it('keeps Backlog and To Do, and starts anything later in To Do for a person who edits a hosted space', () => {
    expect(startStatus(edit, 'backlog')).toBe('backlog');
    expect(startStatus(edit, 'todo')).toBe('todo');
    expect(startStatus(edit, 'inprogress')).toBe('todo');
    expect(startStatus(edit, 'done')).toBe('todo');
    expect(startStatus(undefined, 'done')).toBe('todo');
  });

  it('keeps any status for a person who manages the space, and in the local edition', () => {
    expect(startStatus(manage, 'done')).toBe('done');
    edition.hosted = false;
    expect(startStatus(edit, 'inprogress')).toBe('inprogress');
  });
});
