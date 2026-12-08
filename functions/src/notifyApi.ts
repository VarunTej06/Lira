import type { Verdict } from './verdict';

export interface ScanReport { blobPath: string; verdict: Verdict; eventId: string }
export interface NotifyDeps { getToken: (scope: string) => Promise<string>; fetch: typeof fetch }
export interface NotifyTarget { apiBaseUrl: string; audience: string }

export const API_TIMEOUT_MS = 10_000;

/**
 * Tells the API the verdict. Returns when the event is finished (done, row gone, or a refusal a retry cannot fix);
 * throws on a server error, a network failure or a timeout so Event Grid delivers the event again.
 */
export async function notifyApi(target: NotifyTarget, report: ScanReport, deps: NotifyDeps): Promise<'done' | 'gone' | 'rejected'> {
  const token = await deps.getToken(`${target.audience}/.default`);
  const response = await deps.fetch(`${target.apiBaseUrl}/internal/attachments/scan-result`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(report),
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  });
  if (response.status === 204) return 'done';
  if (response.status === 404) return 'gone';
  if (response.status >= 500) throw new Error(`API answered ${response.status}`);
  return 'rejected';
}
