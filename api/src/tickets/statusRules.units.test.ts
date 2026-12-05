import { describe, expect, it } from 'vitest';
import { statusRefusal } from './statusRules';

describe('statusRefusal', () => {
  // [level, from (undefined: a new ticket), to, expected]
  const cases: [Parameters<typeof statusRefusal>[0], string | undefined, string, ReturnType<typeof statusRefusal>][] = [
    ['edit', undefined, 'backlog', null],
    ['edit', undefined, 'todo', null],
    ['edit', undefined, 'inprogress', 'step'],
    ['edit', undefined, 'done', 'step'],
    ['manage', undefined, 'done', null],
    ['edit', 'todo', 'inprogress', null],
    ['edit', 'inprogress', 'todo', null],
    ['edit', 'done', 'inprogress', null],
    ['edit', 'backlog', 'todo', null],
    ['edit', 'todo', 'done', 'step'],
    ['edit', 'backlog', 'done', 'step'],
    ['edit', 'done', 'backlog', 'step'],
    ['manage', 'backlog', 'done', null],
    ['manage', 'done', 'backlog', null],
    ['edit', 'done', 'done', null],
    ['edit', 'shipped', 'done', null],
    ['edit', 'shipped', 'backlog', null],
    ['edit', 'shipped', 'shipped', null],
  ];
  it.each(cases)('%s: %s -> %s gives %s', (level, from, to, expected) => {
    expect(statusRefusal(level, from, to)).toBe(expected);
  });

  it('refuses an unknown status as the new one, whoever asks and whatever the ticket held', () => {
    for (const level of ['edit', 'manage'] as const) {
      expect(statusRefusal(level, undefined, 'shipped')).toBe('unknown');
      expect(statusRefusal(level, 'todo', 'shipped')).toBe('unknown');
      expect(statusRefusal(level, 'old', 'shipped')).toBe('unknown');
      expect(statusRefusal(level, 'todo', '')).toBe('unknown');
    }
  });
});
