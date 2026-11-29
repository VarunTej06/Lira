import { describe, expect, it } from 'vitest';
import { placeholderKeys, withKeys } from './listKeys';

describe('withKeys', () => {
  it('keys each item by its text, numbering repeats, and keeps its position', () => {
    expect(withKeys(['a', 'b', 'a'])).toEqual([{ key: 'a', item: 'a', index: 0 }, { key: 'b', item: 'b', index: 1 }, { key: 'a#2', item: 'a', index: 2 }]);
  });

  it('keeps an item\'s key when another is added before it', () => {
    const before = withKeys(['x', 'y']).find(k => k.item === 'y')?.key;
    const after = withKeys(['new', 'x', 'y']).find(k => k.item === 'y')?.key;
    expect(after).toBe(before);
  });

  it('takes the text from a function for objects, and gives unique keys even then', () => {
    const keys = withKeys([{ id: 'r1' }, { id: 'r2' }, { id: 'r1' }], r => r.id).map(k => k.key);
    expect(keys).toEqual(['r1', 'r2', 'r1#2']);
    expect(new Set(keys).size).toBe(3);
  });
});

describe('placeholderKeys', () => {
  it('numbers alike placeholders from 1', () => {
    expect(placeholderKeys(3, 'card')).toEqual(['card-1', 'card-2', 'card-3']);
  });
});
