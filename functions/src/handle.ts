import type { ScanConfig } from './config';
import { checkEvent } from './event';
import { type NotifyDeps, notifyApi } from './notifyApi';
import { type BlobFactory, type QuarantineOptions, DEFAULT_QUARANTINE, quarantineBlob } from './quarantine';
import { toVerdict } from './verdict';

/** Structured fields only: never a file name or a blob path (they carry ids, but the rule is no paths in logs). */
export interface Log {
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}

export interface Deps extends NotifyDeps { openBlob: BlobFactory; quarantine?: QuarantineOptions }

/** Handles one scan-result event. Returns normally when retrying would not help; throws when it should be retried. */
export async function handleScanEvent(raw: unknown, config: ScanConfig, deps: Deps, log: Log): Promise<void> {
  const checked = checkEvent(raw, config.accountHost);
  if (!checked.ok) {
    log.warn('scan event ignored', { reason: checked.reason });
    return;
  }
  const verdict = toVerdict(checked.scanResultType);
  const fields = { eventId: checked.eventId, verdict };
  if (verdict === 'malicious') {
    const moved = await quarantineBlob(deps.openBlob, checked.blobPath, deps.quarantine ?? DEFAULT_QUARANTINE);
    log.info('blob quarantined', { ...fields, moved });
  }
  const outcome = await notifyApi(config, { blobPath: checked.blobPath, verdict, eventId: checked.eventId }, deps);
  if (outcome === 'done') log.info('scan result recorded', fields);
  else if (outcome === 'gone') log.warn('attachment row not found', fields);
  else log.error('API refused the scan result', fields);
}
