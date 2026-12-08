import { describe, expect, it } from 'vitest';
import { toVerdict } from './verdict';

describe('toVerdict', () => {
  it('maps a clean scan to clean', () => { expect(toVerdict('No threats found')).toBe('clean'); });
  it('maps a threat to malicious', () => { expect(toVerdict('Malicious')).toBe('malicious'); });
  it('treats a scan that did not run, or an unknown value, as failed', () => {
    expect(toVerdict('Not Scanned')).toBe('failed');
    expect(toVerdict('Error')).toBe('failed');
    expect(toVerdict('something new')).toBe('failed');
  });
});
