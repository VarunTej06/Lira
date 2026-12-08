import { z } from 'zod';

export const ATTACHMENTS_CONTAINER = 'attachments';
const MAX_PATH = 1024;

// From https://learn.microsoft.com/en-us/azure/defender-for-cloud/defender-for-storage-configure-malware-scan
const scanEvent = z.object({
  id: z.string().min(1),
  eventType: z.literal('Microsoft.Security.MalwareScanningResult'),
  data: z.object({ blobUri: z.string().min(1), scanResultType: z.string().min(1) }),
});

export type EventCheck =
  | { ok: true; eventId: string; blobPath: string; scanResultType: string }
  | { ok: false; reason: 'malformed' | 'foreign' };

/** The path inside the container, decoded, or null when it is not a safe path. */
function pathInContainer(uri: URL): string | null {
  const [, container, ...rest] = uri.pathname.split('/');
  if (container !== ATTACHMENTS_CONTAINER || rest.length === 0) return null;
  try {
    const path = rest.map(decodeURIComponent).join('/');
    const segments = path.split('/'); // again after decoding, so an encoded slash cannot hide a ".."
    const bad = segments.some(s => s === '' || s === '.' || s === '..' || s.includes('\\')) || path.length > MAX_PATH;
    return bad ? null : path;
  } catch {
    return null;
  }
}

const DOT_DOT = /(^|[/\\])\.\.([/\\?#]|$)/;

/** The URL parser quietly resolves ".." (also as %2e%2e), so look at the text as sent, plain and decoded. */
function hasDotDot(raw: string): boolean {
  try { return DOT_DOT.test(raw) || DOT_DOT.test(decodeURIComponent(raw)); } catch { return true; }
}

/** Accepts only a scan result for a blob in our attachments container; anything else is not ours to act on. */
export function checkEvent(raw: unknown, accountHost: string): EventCheck {
  const parsed = scanEvent.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: 'malformed' };
  if (hasDotDot(parsed.data.data.blobUri)) return { ok: false, reason: 'foreign' };
  let uri: URL;
  try { uri = new URL(parsed.data.data.blobUri); } catch { return { ok: false, reason: 'malformed' }; }
  if (uri.protocol !== 'https:' || uri.host.toLowerCase() !== accountHost) return { ok: false, reason: 'foreign' };
  const blobPath = pathInContainer(uri);
  if (blobPath === null) return { ok: false, reason: 'foreign' };
  return { ok: true, eventId: parsed.data.id, blobPath, scanResultType: parsed.data.data.scanResultType };
}
