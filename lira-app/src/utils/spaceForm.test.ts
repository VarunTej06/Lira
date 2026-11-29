import { describe, expect, it } from 'vitest';
import { keyFromName, spaceFormFields } from './spaceForm';

describe('keyFromName', () => {
  it('takes the first letter of each word in capitals, at most five', () => {
    expect(keyFromName('python mastery course')).toBe('PMC');
    expect(keyFromName('a b c d e f g')).toBe('ABCDE');
    expect(keyFromName('')).toBe('');
    expect(keyFromName('two  spaces')).toBe('TS');
  });
});

describe('spaceFormFields', () => {
  it('trims the text and upper-cases the key', () => {
    expect(spaceFormFields('  Lira ', ' li ', 'rocket', ' hi ')).toEqual({ name: 'Lira', key: 'LI', icon: 'rocket', description: 'hi' });
  });
});
