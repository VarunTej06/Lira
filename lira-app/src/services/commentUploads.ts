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

/** The ids the comment should carry: new files are uploaded first, files that are already on the server keep their id. The first refusal stops it. */
export async function uploadCommentFiles(orgId: string, ticketId: number, files: Attachment[]): Promise<AuthResult<string[]>> {
  const ids: string[] = [];
  for (const attachment of files) {
    const file = picked.get(attachment.id);
    let serverId = file ? uploaded.get(attachment.id) : attachment.id;
    if (file && !serverId) {
      // Through the shared queue, so the file shows its progress and its malware check on the ticket and on the comment's chip. The comment
      // can be posted while the check runs: the server accepts a file that is still being checked.
      const { id, done } = enqueueUpload(orgId, ticketId, file, attachment.id);
      const result = await done;
      if (!result.ok) {
        dismissUpload(id); // this flow tells the person itself; the panel need not offer a second Retry
        return { ...result, message: `${attachment.name}: ${result.fields?.type ?? result.fields?.size ?? result.fields?.name ?? result.message}` };
      }
      serverId = result.data.id;
      uploaded.set(attachment.id, serverId);
    }
    ids.push(serverId ?? attachment.id);
  }
  return { ok: true, data: ids };
}

/** Called once the comment is saved: the waiting files are no longer needed. */
export function forgetCommentFiles(files: Attachment[]): void {
  for (const { id } of files) { picked.delete(id); uploaded.delete(id); }
}
