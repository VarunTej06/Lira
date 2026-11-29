import { describe, expect, it } from 'vitest';
import { quoteIdent } from './identifier';

describe('quoteIdent', () => {
  it('double-quotes a plain name', () => {
    expect(quoteIdent('t_1a2b3c')).toBe('"t_1a2b3c"');
  });

  it('rejects anything that could end the quotes or add a statement', () => {
    for (const bad of ['', 'a"b', 'a;drop table x', 'A', 'a b', 'a-b', "a'b", 'a.b']) {
      expect(() => quoteIdent(bad)).toThrow('Unsafe SQL identifier');
    }
  });
});
