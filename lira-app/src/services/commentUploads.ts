import { v4 as uuidv4 } from 'uuid';
import type { Attachment } from '../types/issue';
import { dismissUpload, enqueueUpload } from './uploadQueue';
import type { AuthResult } from './authApi';

/**
 * Hosted edition: files on a comment are ticket attachments. A file the person picks waits here as a File (nothing is read into the
 * ticket or the browser's storage) until the comment is posted; then each is uploaded and the comment names the ids the server gave.
 */
const picked = new Map<string, File>();
/** Files already uploaded for a comment that was then refused, so a retry does not upload them twice. */
const uploaded = new Map<string, string>();

/** A picked file as the draft's list shows it. */
export function draftFile(file: File): Attachment {
  const attachment: Attachment = { id: uuidv4(), name: file.name || 'pasted-file', size: file.size, type: file.type, createdAt: new Date() };
  picked.set(attachment.id, file);
  return attachment;
}

/** One file's way to a server id: it is sent now, or it is already there, or an earlier try already sent it. */
async function sendOne(orgId: string, ticketId: number, attachment: Attachment): Promise<AuthResult<string>> {
  const file = picked.get(attachment.id);
  if (!file) return { ok: true, data: attachment.id };
  const sent = uploaded.get(attachment.id);
  if (sent) return { ok: true, data: sent };
  // Through the shared queue, so the file shows its progress and its malware check on the ticket and on the comment's chip. The comment
  // can be posted while the check runs: the server accepts a file that is still being checked.
  const { id, done } = enqueueUpload(orgId, ticketId, file, attachment.id);
  const result = await done;
  if (!result.ok) {
    dismissUpload(id); // this flow tells the person itself; the panel need not offer a second Retry
    return { ...result, message: `${attachment.name}: ${result.fields?.type ?? result.fields?.size ?? result.fields?.name ?? result.message}` };
  }
  uploaded.set(attachment.id, result.data.id);
  return { ok: true, data: result.data.id };
}

/**
 * The ids the comment should carry: new files are uploaded first, all at once, and files that are already on the server keep their id.
 * If any file is refused nothing is posted and the first refused file in the list is named; the files that did arrive are remembered.
 */
export async function uploadCommentFiles(orgId: string, ticketId: number, files: Attachment[]): Promise<AuthResult<string[]>> {
  const results = await Promise.all(files.map(attachment => sendOne(orgId, ticketId, attachment)));
  const ids: string[] = [];
  for (const result of results) {
    if (!result.ok) return result;
    ids.push(result.data);
  }
  return { ok: true, data: ids };
}

/** Called once the comment is saved: the waiting files are no longer needed. */
export function forgetCommentFiles(files: Attachment[]): void {
  for (const { id } of files) { picked.delete(id); uploaded.delete(id); }
}
