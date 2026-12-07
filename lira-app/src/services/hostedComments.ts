import { db } from '../db/db';
import type { Attachment, Comment, Issue } from '../types/issue';
import { alertDialog } from '../components/common/dialogStore';
import { updateIssue } from '../hooks/useIssues';
import { activeOrg } from '../utils/hostedOrg';
import { isHosted } from '../utils/edition';
import { reportError } from '../utils/reportError';
import { writeFromServer } from './hostedSync';
import { forgetCommentFiles, uploadCommentFiles } from './commentUploads';
import { addCommentOnServer, editCommentOnServer, type Versioned } from './workspaceApi';
import type { AuthResult } from './authApi';

/**
 * Adding and editing a comment. Local edition: the comment is written to the ticket like any other change. Hosted edition: the
 * server writes it (it sets the author and the time, and refuses anyone but the author an edit), and the cache gets the server's copy.
 * Both return the ticket's comments after the change, or null when it was refused (the person has been told; their text is still theirs).
 */
async function throughServer(ticketId: number, call: (org: string) => Promise<AuthResult<Versioned<Issue>>>): Promise<Comment[] | null> {
  const org = activeOrg();
  const result = org ? await call(org) : undefined;
  if (!result?.ok) {
    void alertDialog({ title: 'Comment not saved', message: result?.message ?? 'You are not signed in to an organisation.' }).catch(reportError('say why a comment was not saved'));
    return null;
  }
  const { comments, activity, version, updatedAt } = result.data;
  // Only what the comment changed: a ticket edit still waiting to be sent must not be overwritten by the server's older copy
  await writeFromServer(() => db.issues.update(ticketId, { comments, activity, version, updatedAt }));
  return comments;
}

/** Uploads the comment's new files first; if one is refused nothing is posted and the person keeps their text and files. */
async function withFiles(org: string, ticketId: number, files: Attachment[], save: (ids: string[]) => Promise<AuthResult<Versioned<Issue>>>) {
  const uploaded = await uploadCommentFiles(org, ticketId, files);
  if (!uploaded.ok) return uploaded;
  const saved = await save(uploaded.data);
  if (saved.ok) forgetCommentFiles(files);
  return saved;
}

export async function addComment(issue: Issue & { id: number }, comment: Comment): Promise<Comment[] | null> {
  if (isHosted()) {
    return throughServer(issue.id, org => withFiles(org, issue.id, comment.attachments ?? [], ids => addCommentOnServer(org, issue.id, comment.content, ids)));
  }
  const next = [...(issue.comments ?? []), comment];
  await updateIssue(issue.id, { comments: next });
  return next;
}

export async function editComment(issue: Issue & { id: number }, commentId: string, content: string, attachments: Attachment[]): Promise<Comment[] | null> {
  if (isHosted()) return throughServer(issue.id, org => withFiles(org, issue.id, attachments, ids => editCommentOnServer(org, issue.id, commentId, content, ids)));
  const next = (issue.comments ?? []).map(c => (c.id === commentId ? { ...c, content, attachments, updatedAt: new Date() } : c));
  await updateIssue(issue.id, { comments: next });
  return next;
}
