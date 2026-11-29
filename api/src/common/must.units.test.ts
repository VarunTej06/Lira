import { describe, expect, it } from 'vitest';
import { must } from './must';

describe('must', () => {
  it('returns a value that is there, including falsy ones', () => {
    expect([must(0), must(''), must(false), must('x')]).toEqual([0, '', false, 'x']);
  });

  it('throws a plain error for null and undefined, naming what was missing', () => {
    expect(() => must(null)).toThrow('Expected a value, got null');
    expect(() => must(undefined, 'ticket id')).toThrow('Expected a ticket id, got undefined');
  });
});
