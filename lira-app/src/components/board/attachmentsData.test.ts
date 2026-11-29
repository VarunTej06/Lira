import { afterEach, describe, expect, it } from 'vitest';
import { appStorage } from '../../utils/appStorage';
import { formatBytes, savedAttachments } from './attachmentsData';

afterEach(() => appStorage.remove('att-test'));

describe('formatBytes', () => {
  it('reads as people do: one decimal at most, no trailing .0', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(245760)).toBe('240 KB');
    expect(formatBytes(1048576)).toBe('1 MB');
    expect(formatBytes(1536)).toBe('1.5 KB');
  });
});

describe('savedAttachments', () => {
  it('gives the saved list, or null when it is missing, empty, not a list or unreadable', () => {
    expect(savedAttachments('att-test')).toBeNull();
    appStorage.set('att-test', '[]');
    expect(savedAttachments('att-test')).toBeNull();
    appStorage.set('att-test', '{"a":1}');
    expect(savedAttachments('att-test')).toBeNull();
    appStorage.set('att-test', '{broken');
    expect(savedAttachments('att-test')).toBeNull();
    appStorage.set('att-test', '[{"id":"a"}]');
    expect(savedAttachments('att-test')).toEqual([{ id: 'a' }]);
  });
});
