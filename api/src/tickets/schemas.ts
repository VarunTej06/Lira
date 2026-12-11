import { z } from 'zod';

const text = (max: number) => z.string().max(max, `Use at most ${max} characters.`);
const short = text(100);
const when = z.iso.datetime({ offset: true });
const id = z.number().int().positive();

const subtask = z.strictObject({ id: short, title: text(500), completed: z.boolean(), createdAt: when });
// `authorId` is optional so comments imported from a workspace file, which has no account ids, still validate.
/** The most files one comment can point at. */
export const COMMENT_FILES_MAX = 20;
/** A file of a comment is only a reference to a ticket attachment (ADR-0011); the file itself is stored once, with the ticket. */
const fileRef = z.strictObject({ id: z.uuid(), name: text(255), size: z.number().int().min(0), type: text(100), createdAt: when });
const comment = z.strictObject({
  id: short, author: short, authorInitials: text(10), authorId: z.uuid().optional(), content: text(100000), createdAt: when, updatedAt: when.optional(),
  attachments: z.array(fileRef).max(COMMENT_FILES_MAX).optional(),
});
/**
 * What a person sends for a comment: the text and the ids of files already uploaded to the same ticket. The author, the times and the
 * name, size and type of each file are the server's. A comment needs text or at least one file.
 */
export const commentBodySchema = z.strictObject({
  content: text(100000),
  attachmentIds: z.array(z.uuid()).max(COMMENT_FILES_MAX, `Add at most ${COMMENT_FILES_MAX} files.`).refine(ids => new Set(ids).size === ids.length, 'Add each file once.').optional(),
}).refine(b => b.content.trim().length > 0 || (b.attachmentIds?.length ?? 0) > 0, { path: ['content'], message: 'Write a comment or add a file.' });
export type CommentBody = z.infer<typeof commentBodySchema>;
const activity = z.strictObject({
  id: short, type: z.enum(['comment', 'status_change', 'field_change', 'created', 'attachment']), author: short, authorInitials: text(10),
  description: text(2000), oldValue: text(2000).optional(), newValue: text(2000).optional(), createdAt: when,
});
const link = z.strictObject({ id: short, issueId: id, linkType: z.enum(['relates_to', 'blocks', 'blocked_by', 'duplicates', 'duplicated_by', 'cloned_by']) });
/** The most status changes kept on a ticket. */
export const STATUS_LOG_MAX = 500;
const statusChange = z.strictObject({ from: short, to: short, at: when });

/**
 * The fields of a ticket as the app sends them. Unknown fields are refused (mass assignment), so the id, the organisation,
 * the key, the version and the attachments can never be set from a request. Attachments have their own endpoints (ADR-0011).
 */
const fields = {
  parentId: id.optional(), epicId: id.optional(),
  title: z.string().trim().min(1, 'Enter a title.').max(500, 'Use at most 500 characters.'),
  type: z.enum(['task', 'bug', 'epic', 'subtask']),
  status: z.string().min(1).max(50),
  priority: z.enum(['highest', 'high', 'medium', 'low', 'lowest']),
  assigneeId: z.uuid().nullable().optional(), assigneeInitials: text(10).optional(),
  rank: z.number().finite(),
  description: text(200000), reporter: short, reporterInitials: text(10),
  blocked: z.boolean().optional(), blockedByIds: z.array(id).max(100).optional(), blockedAt: when.optional(),
  dueDate: when.optional(), startDate: when.optional(), resolvedAt: when.optional(),
  labels: z.array(text(50)).max(50), inheritedLabels: z.array(text(50)).max(50).optional(),
  subtasks: z.array(subtask).max(200), comments: z.array(comment).max(500), activity: z.array(activity).max(2000),
  linkedIssues: z.array(link).max(100), watchers: z.array(short).max(200),
  timeEstimate: z.number().int().min(0).optional(), timeLogged: z.number().int().min(0).optional(),
  category: short.optional(), team: short.optional(), epicLink: short.optional(), storyPoints: z.number().min(0).max(1000).optional(),
  sprint: text(20).optional(), sprintHistory: z.array(text(20)).max(100).optional(), statusLog: z.array(statusChange).max(STATUS_LOG_MAX).optional(),
  // The key a ticket had where it was imported from (e.g. "CERT-14"), so a second import can skip it.
  importedKey: short.optional(),
};

export const createTicketSchema = z.strictObject(fields);

/**
 * An update names the version the person saw and any of the fields. The space of a ticket cannot be changed here. A field that
 * may be left empty is cleared by sending null. The status log is not among them: the server writes it when the status changes,
 * so its times are the server's and a request cannot rewrite it (an import brings its history only when it creates the ticket). The same
 * goes for everything that says who did what and when: `resolvedAt` (stamped when the status reaches done), `activity`, `comments` (they have
 * their own routes), `reporter`, `reporterInitials`, `blockedAt`, `watchers` and `sprintHistory` (the earlier sprints of a ticket moved to a later one; a sprint's close route and a ticket update add to it). The server writes them (serverOwned.ts); a create keeps what an import brings.
 */
const SERVER_OWNED = new Set(['statusLog', 'sprintHistory', 'resolvedAt', 'activity', 'comments', 'reporter', 'reporterInitials', 'blockedAt', 'watchers']);
const CLEARABLE = new Set(['parentId', 'epicId', 'assigneeId', 'assigneeInitials', 'blocked', 'blockedByIds', 'blockedAt', 'dueDate', 'startDate', 'inheritedLabels', 'timeEstimate', 'timeLogged', 'category', 'team', 'epicLink', 'storyPoints', 'sprint']);
export const updateTicketSchema = z.strictObject({
  version: z.number().int().min(1),
  ...Object.fromEntries(Object.entries(fields).filter(([k]) => !SERVER_OWNED.has(k)).map(([k, v]) => [k, (CLEARABLE.has(k) ? z.unknown().pipe(z.null().or(v)) : v).optional()])),
}).refine(v => Object.keys(v).some(k => k !== 'version'), { message: 'Nothing to change.' });

export const deleteTicketSchema = z.strictObject({ version: z.number().int().min(1) });

export type CreateTicket = z.infer<typeof createTicketSchema>;
/** Each value was checked by its own schema above; the service only moves them into columns and the document. */
export type UpdateTicket = { version: number } & Record<string, unknown>;

/** The fields that are columns; everything else goes in the JSON document. */
export const COLUMN_FIELDS = ['parentId', 'epicId', 'title', 'type', 'status', 'priority', 'assigneeId', 'rank'] as const;
