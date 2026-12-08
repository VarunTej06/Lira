import type { ServerAttachment } from '../services/attachmentsApi';
import type { UploadItem } from '../services/uploadQueue';
import { phaseOfStatus, type UploadPhase } from './attachmentStatus';

/** One line of a ticket's Attachments panel: a file on the server, or one still on its way. */
export interface FileRow {
  key: string;
  name: string;
  size: number;
  phase: UploadPhase;
  percent: number;
  message?: string;
  /** The server's id, once the file is stored. */
  attachmentId?: string;
  /** The queue entry, while there is one: what Retry and Remove act on for a failed upload. */
  queueId?: string;
}

/**
 * The panel's rows: the server's list (its status is the truth) and, first, the queue's files that the list does not show yet
 * (still uploading, failed, or stored a moment ago before the list was read again).
 */
export function rowsFor(files: readonly ServerAttachment[], queue: readonly UploadItem[], ticketId: number): FileRow[] {
  const onTheWay = queue.filter(i => i.ticketId === ticketId && !files.some(f => f.id === i.attachmentId))
    .map((i): FileRow => ({ key: i.id, name: i.name, size: i.size, phase: i.phase, percent: i.percent, message: i.message, attachmentId: i.attachmentId, queueId: i.id }));
  const stored = files.map((f): FileRow => ({ key: f.id, name: f.name, size: f.size, phase: phaseOfStatus(f.status), percent: 100, attachmentId: f.id }));
  return [...onTheWay, ...stored];
}

/** What a comment's file chip shows: the state of the queue entry for that file (by its draft id or its server id), if this tab has one. */
export function chipState(fileId: string, queue: readonly UploadItem[]): { phase: UploadPhase; percent: number } | undefined {
  const item = queue.find(i => i.clientId === fileId || i.attachmentId === fileId);
  return item && { phase: item.phase, percent: item.percent };
}
