import { describe, expect, it } from 'vitest';
import { STATUS_LOG_MAX } from './schemas';
import { appendStatusChange, resolvedChange } from './tickets.service';

const at = new Date('2026-12-06T10:00:00.000Z');

describe('appendStatusChange', () => {
  it('adds the move with the given time to a log, or starts one when the ticket has none', () => {
    expect(appendStatusChange(null, 'todo', 'done', at)).toEqual([{ from: 'todo', to: 'done', at: '2026-12-06T10:00:00.000Z' }]);
    const old = [{ from: 'backlog', to: 'todo', at: '2026-01-01T00:00:00.000Z' }];
    expect(appendStatusChange(old, 'todo', 'done', at)).toHaveLength(2);
    expect(old).toHaveLength(1);
  });

  it('keeps only the last entries when the log is full (edge: exactly at the limit)', () => {
    const full = Array.from({ length: STATUS_LOG_MAX }, (_, i) => ({ from: 'a', to: `s${i}`, at: '2026-01-01T00:00:00.000Z' }));
    const next = appendStatusChange(full, 'a', 'last', at);
    expect([next.length, next[0].to, next[STATUS_LOG_MAX - 1].to]).toEqual([STATUS_LOG_MAX, 's1', 'last']);
  });
});

describe('resolvedChange', () => {
  it('gives the time when a ticket reaches done, null when it leaves done, and nothing otherwise', () => {
    expect(resolvedChange('inprogress', 'done', at)).toBe('2026-12-06T10:00:00.000Z');
    expect(resolvedChange('done', 'todo', at)).toBeNull();
    expect(resolvedChange('todo', 'inprogress', at)).toBeUndefined();
  });

  it('leaves it alone when the status stays done, and for an unknown old status (edge)', () => {
    expect(resolvedChange('done', 'done', at)).toBeUndefined();
    expect(resolvedChange('legacy', 'done', at)).toBe('2026-12-06T10:00:00.000Z');
    expect(resolvedChange('legacy', 'other', at)).toBeUndefined();
  });
});
