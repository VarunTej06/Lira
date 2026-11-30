import { describe, expect, it } from 'vitest';
import { matchesDeclaredType } from './file-signature';
import { ALLOWED_TYPES } from './schemas';

const bytes = (hex: string, pad = 16) => Buffer.concat([Buffer.from(hex, 'hex'), Buffer.alloc(pad)]);
const text = (s: string) => Buffer.from(s, 'utf8');
const webp = Buffer.concat([text('RIFF'), Buffer.alloc(4), text('WEBPVP8 ')]);

describe('matchesDeclaredType', () => {
  it('accepts the real start of each binary kind', () => {
    expect(matchesDeclaredType('image/png', bytes('89504e470d0a1a0a'))).toBe(true);
    expect(matchesDeclaredType('image/jpeg', bytes('ffd8ffe0'))).toBe(true);
    expect(matchesDeclaredType('image/gif', text('GIF87a......'))).toBe(true);
    expect(matchesDeclaredType('image/gif', text('GIF89a......'))).toBe(true);
    expect(matchesDeclaredType('image/webp', webp)).toBe(true);
    expect(matchesDeclaredType('application/pdf', text('%PDF-1.7\n'))).toBe(true);
    expect(matchesDeclaredType('application/zip', bytes('504b0304'))).toBe(true);
  });

  it('accepts the Office kinds: zip based for the new ones, the old container for the legacy ones', () => {
    for (const t of ['wordprocessingml.document', 'spreadsheetml.sheet', 'presentationml.presentation']) {
      expect(matchesDeclaredType(`application/vnd.openxmlformats-officedocument.${t}`, bytes('504b0304')), t).toBe(true);
    }
    for (const t of ['application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint']) expect(matchesDeclaredType(t, bytes('d0cf11e0a1b11ae1')), t).toBe(true);
  });

  it('accepts ordinary text, with or without a byte order mark', () => {
    for (const t of ['text/plain', 'text/csv', 'text/markdown', 'application/json']) expect(matchesDeclaredType(t, text('# notes\n<b>fine</b>')), t).toBe(true);
    expect(matchesDeclaredType('application/json', text('\uFEFF{"a":1}'))).toBe(true);
  });

  it('error: HTML declared as a picture is refused', () => {
    expect(matchesDeclaredType('image/png', text('<!doctype html><html>'))).toBe(false);
  });

  it('error: a Windows or Linux program, or random bytes, declared as a PDF is refused', () => {
    expect(matchesDeclaredType('application/pdf', bytes('4d5a9000'))).toBe(false);
    expect(matchesDeclaredType('application/pdf', bytes('7f454c46'))).toBe(false);
    expect(matchesDeclaredType('application/pdf', bytes('0123456789abcdef'))).toBe(false);
  });

  it('error: a page or script declared as a text kind is refused, in any case and after a mark or spaces', () => {
    for (const s of ['<svg onload=x>', '<SCRIPT>', ' \n<html>', '\uFEFF<?xml ?>', '<!DOCTYPE html>']) expect(matchesDeclaredType('text/plain', text(s)), s).toBe(false);
    expect(matchesDeclaredType('application/json', text('<svg/>'))).toBe(false);
  });

  it('edge case: an empty or too short buffer never matches, and neither does a type with no signature', () => {
    expect(matchesDeclaredType('image/png', Buffer.alloc(0))).toBe(false);
    expect(matchesDeclaredType('text/plain', Buffer.alloc(0))).toBe(false);
    expect(matchesDeclaredType('image/webp', text('RIFF'))).toBe(false);
    expect(matchesDeclaredType('application/octet-stream', bytes('89504e470d0a1a0a'))).toBe(false);
  });

  it('every type the schema allows is known here, so none can slip through unchecked', () => {
    const unchecked = ALLOWED_TYPES.filter(t => matchesDeclaredType(t, text('\u0001\u0002 unknown start')) && !t.startsWith('text/') && t !== 'application/json');
    expect(unchecked).toEqual([]);
  });
});
