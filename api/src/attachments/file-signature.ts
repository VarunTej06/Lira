/** Bytes a file of each declared type must start with (offset, hex). Every part has to match. */
const ZIP: Part[] = [[0, '504b0304']];
const OLE: Part[] = [[0, 'd0cf11e0a1b11ae1']];
type Part = [offset: number, hex: string];

const SIGNATURES: Record<string, Part[]> = {
  'image/png': [[0, '89504e470d0a1a0a']],
  'image/jpeg': [[0, 'ffd8ff']],
  'image/gif': [[0, '474946383761']], // GIF87a; GIF89a is checked below
  'image/webp': [[0, '52494646'], [8, '57454250']],
  'application/pdf': [[0, '255044462d']],
  'application/zip': ZIP,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ZIP,
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ZIP,
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ZIP,
  'application/msword': OLE,
  'application/vnd.ms-excel': OLE,
  'application/vnd.ms-powerpoint': OLE,
};

const GIF89A: Part[] = [[0, '474946383961']];

/** Text kinds have no signature; what is refused is a start that a browser would run as a page. */
const TEXT_TYPES: readonly string[] = ['text/plain', 'text/csv', 'text/markdown', 'application/json'];
const RUNNABLE_START = /^\uFEFF?\s*(?:<!doctype|<html|<svg|<script|<\?xml)/i;

const matches = (head: Buffer, parts: Part[]): boolean => parts.every(([offset, hex]) => head.subarray(offset, offset + hex.length / 2).toString('hex') === hex);

/** True when the first bytes of a file fit the type it was declared as. Anything unknown or empty does not fit. */
export function matchesDeclaredType(type: string, head: Buffer): boolean {
  if (head.length === 0) return false;
  if (TEXT_TYPES.includes(type)) return !RUNNABLE_START.test(head.toString('utf8'));
  const parts = SIGNATURES[type];
  if (!parts) return false;
  return matches(head, parts) || (type === 'image/gif' && matches(head, GIF89A));
}
