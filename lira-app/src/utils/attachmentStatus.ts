import type { AttachmentStatus } from '../services/attachmentsApi';

/** What a file on a ticket is doing, as the person sees it: the server's scan result, plus the two steps that happen before it. */
export type UploadPhase = 'uploading' | 'checking' | 'clean' | 'blocked' | 'scan_failed' | 'upload_failed';

const FROM_SERVER: Record<AttachmentStatus, UploadPhase> = { scanning: 'checking', clean: 'clean', blocked: 'blocked', scan_failed: 'scan_failed' };

/** A row from an older server has no status: it was stored before scanning existed, so it is usable. */
export const phaseOfStatus = (status: AttachmentStatus | undefined): UploadPhase => FROM_SERVER[status ?? 'clean'];

export const PHASE_LABEL: Record<UploadPhase, string> = {
  uploading: 'Uploading',
  checking: 'Checking for malware',
  clean: 'Ready',
  blocked: 'Blocked: malware found',
  scan_failed: 'Could not be checked',
  upload_failed: 'Upload failed',
};

/** The phases that end the wait for the scan. */
export const isSettled = (phase: UploadPhase): boolean => phase === 'clean' || phase === 'blocked' || phase === 'scan_failed';

/** The text next to a file's bar or name: "Uploading 64%" while sending, the plain label otherwise. */
export const phaseText = (phase: UploadPhase, percent = 0): string => (phase === 'uploading' ? `${PHASE_LABEL.uploading} ${Math.round(percent)}%` : PHASE_LABEL[phase]);
