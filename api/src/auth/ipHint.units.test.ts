import { describe, expect, it } from 'vitest';
import { ipHint } from './ipHint';

describe('ipHint', () => {
  it('zeroes the last number of an IPv4 address', () => {
    expect(ipHint('203.0.113.77')).toBe('203.0.113.0');
    expect(ipHint('  10.1.2.3 ')).toBe('10.1.2.0');
  });

  it('reads an IPv4 address written as IPv6 (what the server often sees) as IPv4', () => {
    expect(ipHint('::ffff:127.0.0.1')).toBe('127.0.0.0');
    expect(ipHint('::FFFF:198.51.100.9')).toBe('198.51.100.0');
  });

  it('keeps the first three groups of an IPv6 address, written or compressed', () => {
    expect(ipHint('2001:db8:85a3:8d3:1319:8a2e:370:7344')).toBe('2001:db8:85a3::');
    expect(ipHint('2001:db8::1')).toBe('2001:db8:0::');
    expect(ipHint('2001:0DB8:0000:0000:0000:0000:0000:0001')).toBe('2001:db8:0::');
    expect(ipHint('::1')).toBe('0:0:0::');
    expect(ipHint('fe80::1%eth0')).toBe('fe80:0:0::');
    expect(ipHint('64:ff9b::198.51.100.9')).toBe('64:ff9b:0::');
  });

  it('gives null, never a guess, for anything that is not an address or is missing', () => {
    for (const bad of [undefined, null, '', 'unknown', '999.1.1.1', '1.2.3', '1.2.3.4.5', 'a:b', '1:2:3:4:5:6:7:8:9', '1::2::3', 'g::1', '1:2:3:4:5:6:7::8', '<script>']) {
      expect(ipHint(bad), String(bad)).toBeNull();
    }
  });
});
