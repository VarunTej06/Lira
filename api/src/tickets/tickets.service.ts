import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AttachmentsService } from '../attachments/attachments.service';
import { DbService, type Queryable } from '../db/db.service';
import { ChangesService } from '../realtime/changes.service';
import { MetricsService } from '../observability/metrics.service';
import type { Level } from '../access/access.service';
import { isAssignable } from '../spaces/assignable';
import type { COLUMN_FIELDS, CommentBody, CreateTicket, UpdateTicket } from './schemas';
import { cleanRichText, cleanTicketText } from './richText';
import { COMMENTS_MAX, DONE, buildComment, canEditComment, createRecords, updateRecords, type FileRef, type StoredComment, type Stored } from './serverOwned';
import { statusRefusal } from './statusRules';

/** A change made on someone's behalf by an assistant: the audit row of the ticket says so, and which confirmed preview it came from. */
export interface Via { source: 'viva'; previewId: string; /** Set when the change is an undo, so the audit row says so. */ undo?: true }
/** Who is writing: the person, their address for the audit, and their level on the ticket's space for the status rules. */
export interface Caller { actor: string; name: string; ip: string; level: Level; via?: Via }
const viaDetail = (via: Via | undefined): Record<string, string | boolean> => (via ? { via: via.source, previewId: via.previewId, ...(via.undo ? { undo: true } : {}) } : {});

/** A ticket as an undo puts it back: the columns and the whole document, exactly as they were. */
export interface Restorable { id: number; parentId: number | null; epicId: number | null; type: string; status: string; priority: string; title: string; assigneeId: string | null; rank: number; doc: Record<string, unknown> }

const REFUSALS = {
  unknown: { code: 'invalid_input', message: 'Some fields need attention.', fields: { status: 'Choose Backlog, To Do, In Progress or Done.' } },
  step: {
    code: 'status_step', message: 'Move one step at a time (To Do → In Progress). Someone who manages this space can move it further.',
    fields: { status: 'Move one step at a time. Someone who manages this space can move it further.' },
  },
} as const;

/** Refuses a status the person may not set from where the ticket is now (undefined for a new ticket). */
function requireStatusMove(level: Level, from: string | undefined, to: string): void {
  const refusal = statusRefusal(level, from, to);
  if (refusal) throw new BadRequestException(REFUSALS[refusal]);
}

export type TicketOut = Record<string, unknown> & { id: number; key: string; spaceId: number; version: number };

interface Row {
  id: string; space_id: string; key: string; parent_id: string | null; epic_id: string | null; type: string; status: string; priority: string;
  title: string; assignee_id: string | null; assignee_name: string | null; rank: number; doc: Record<string, unknown>; version: number; created_at: Date; updated_at: Date;
}

/** The assignee's name comes from the person's own record, so a rename shows everywhere; a ticket with no person has no name. */
const SELECT = `SELECT t.id, t.space_id, t.key, t.parent_id, t.epic_id, t.type, t.status, t.priority, t.title, t.assignee_id, u.name AS assignee_name, t.rank, t.doc, t.version, t.created_at, t.updated_at
  FROM tickets t LEFT JOIN users u ON u.id = t.assignee_id`;
/** The names of the columns, fixed here: a request chooses which fields to send, never which column they land in. */
const COLUMN_OF = { parentId: 'parent_id', epicId: 'epic_id', title: 'title', type: 'type', status: 'status', priority: 'priority', assigneeId: 'assignee_id', rank: 'rank' } as const;
const isColumnField = (name: string): name is (typeof COLUMN_FIELDS)[number] => name in COLUMN_OF;

interface CurrentRow {
  space_id: string; assignee_id: string | null; status: string; title: string; type: string; priority: string; parent_id: string | null; epic_id: string | null; doc: Record<string, unknown>; created_at: Date;
}
/** The ticket as a request sees it (names of the app's fields), to tell what a request really changes. */
const storedOf = (r: CurrentRow): Stored => ({ ...r.doc, status: r.status, title: r.title, type: r.type, priority: r.priority, assigneeId: r.assignee_id, parentId: num(r.parent_id), epicId: num(r.epic_id), createdAt: r.created_at.toISOString() });

const num = (v: string | null) => (v === null ? undefined : Number(v));
/** The document first, the columns after it, so nothing in the document can pose as an id, a key or a version. */
const out = (r: Row): TicketOut => ({
  ...r.doc, id: Number(r.id), key: r.key, spaceId: Number(r.space_id), parentId: num(r.parent_id), epicId: num(r.epic_id), type: r.type, status: r.status,
  priority: r.priority, title: r.title, assigneeId: r.assignee_id ?? undefined, assignee: r.assignee_name ?? undefined, rank: r.rank, version: r.version, createdAt: r.created_at.toISOString(), updatedAt: r.updated_at.toISOString(),
});

/** Tickets of one organisation. Every query carries the organisation, so one organisation can never reach another's tickets. */
@Injectable()
export class TicketsService {
  private readonly db: DbService;
  private readonly audit: AuditService;
  private readonly metrics: MetricsService;
  private readonly files: AttachmentsService;
  private readonly changes: ChangesService;

  constructor(@Inject(DbService) db: DbService, @Inject(AuditService) audit: AuditService, @Inject(MetricsService) metrics: MetricsService, @Inject(AttachmentsService) files: AttachmentsService, @Inject(ChangesService) changes: ChangesService) {
    this.db = db;
    this.audit = audit;
    this.metrics = metrics;
    this.files = files;
    this.changes = changes;
  }

  async list(orgId: string, spaceId: number): Promise<TicketOut[]> {
    if ((await this.db.query('SELECT 1 FROM spaces WHERE org_id = $1 AND id = $2', [orgId, spaceId])).rowCount === 0) throw new NotFoundException('Not found.');
    const rows = await this.db.query<Row>(`${SELECT} WHERE t.org_id = $1 AND t.space_id = $2 ORDER BY t.rank, t.id`, [orgId, spaceId]);
    return rows.rows.map(out);
  }

  /** The space a ticket is in, for deciding access. A ticket of another organisation is "not found". */
  async spaceIdOf(orgId: string, id: number): Promise<number> {
    const rows = await this.db.query<{ space_id: string }>('SELECT space_id FROM tickets WHERE org_id = $1 AND id = $2', [orgId, id]);
    if (!rows.rows[0]) throw new NotFoundException('Not found.');
    return Number(rows.rows[0].space_id);
  }

  async get(orgId: string, id: number): Promise<TicketOut> {
    return out(await this.read(this.db, orgId, id));
  }

  /** With `tx` the write joins the caller's transaction and says nothing to open pages: the caller publishes once it has committed. */
  async create(orgId: string, spaceId: number, body: CreateTicket, caller: Caller, tx?: Queryable): Promise<TicketOut> {
    const input = cleanTicketText(body);
    requireStatusMove(caller.level, undefined, input.status);
    if (tx) return out(await this.insert(tx, { orgId, spaceId, input }, caller));
    const row = await this.db.transaction(inner => this.insert(inner, { orgId, spaceId, input }, caller));
    this.metrics.inc('ticket_writes_total', { action: 'create' });
    await this.changes.publish(orgId, { kind: 'ticket', spaceId });
    return out(row);
  }

  private async insert(tx: Queryable, { orgId, spaceId, input }: { orgId: string; spaceId: number; input: CreateTicket }, { actor, name, ip, via }: Caller): Promise<Row> {
    const counter = await tx.query<{ key: string; n: number }>(
      'UPDATE spaces SET next_ticket_no = next_ticket_no + 1 WHERE org_id = $1 AND id = $2 RETURNING key, next_ticket_no - 1 AS n', [orgId, spaceId]);
    if (!counter.rows[0]) throw new NotFoundException('Not found.');
    await this.requireInSpace(tx, orgId, spaceId, [input.parentId, input.epicId]);
    await this.requireAssignable(tx, orgId, spaceId, input.assigneeId);
    const { columns, doc } = split(input);
    const at = new Date();
    if (input.status === DONE && !input.resolvedAt) doc.resolvedAt = at.toISOString();
    Object.assign(doc, createRecords(input, { id: actor, name }, at));
    const made = await tx.query<{ id: string; key: string }>(
      `INSERT INTO tickets (org_id, space_id, key, parent_id, epic_id, type, status, priority, title, assignee_id, rank, doc, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13) RETURNING id, key`,
      [orgId, spaceId, `${counter.rows[0].key}-${counter.rows[0].n}`, columns.parentId ?? null, columns.epicId ?? null, input.type, input.status, input.priority, input.title,
        input.assigneeId ?? null, input.rank, JSON.stringify(doc), actor]);
    await this.audit.record({ actor, orgId, action: 'ticket.create', outcome: 'ok', sourceIp: ip, detail: { ticketId: Number(made.rows[0].id), key: made.rows[0].key, ...viaDetail(via) } }, tx);
    return this.read(tx, orgId, Number(made.rows[0].id));
  }

  /** As `create`: with `tx` the write joins the caller's transaction and the caller publishes after it commits. */
  async update(orgId: string, id: number, body: UpdateTicket, caller: Caller, tx?: Queryable): Promise<TicketOut> {
    if (tx) return out(await this.change(tx, { orgId, id, body }, caller));
    const row = await this.db.transaction(inner => this.change(inner, { orgId, id, body }, caller));
    this.metrics.inc('ticket_writes_total', { action: 'update' });
    await this.changes.publish(orgId, { kind: 'ticket', spaceId: Number(row.space_id) });
    return out(row);
  }

  private async change(tx: Queryable, { orgId, id, body }: { orgId: string; id: number; body: UpdateTicket }, { actor, name, ip, level, via }: Caller): Promise<Row> {
    const { version, ...changes } = cleanTicketText(body);
    const current = await tx.query<CurrentRow>(
      'SELECT space_id, assignee_id, status, title, type, priority, parent_id, epic_id, doc, created_at FROM tickets WHERE org_id = $1 AND id = $2', [orgId, id]);
    if (!current.rows[0]) throw new NotFoundException('Not found.');
    if (typeof changes.status === 'string') requireStatusMove(level, current.rows[0].status, changes.status);
    const spaceId = Number(current.rows[0].space_id);
    await this.requireInSpace(tx, orgId, spaceId, [changes.parentId, changes.epicId].filter((v): v is number => typeof v === 'number'), id);
    // Only a changed person is checked: someone who lost access since being given the ticket must not block every other edit of it.
    const person = changes.assigneeId;
    if (typeof person === 'string' && person !== current.rows[0].assignee_id) await this.requireAssignable(tx, orgId, spaceId, person);
    const { columns, doc } = split(changes);
    Object.assign(doc, updateRecords(storedOf(current.rows[0]), changes, { id: actor, name }, new Date()));
    const sets: string[] = []; const params: unknown[] = [orgId, id, version];
    for (const [name, value] of Object.entries(columns)) { params.push(value); sets.push(`${COLUMN_OF[name as keyof typeof COLUMN_OF]} = $${params.length}`); }
    params.push(JSON.stringify(doc)); sets.push(`doc = jsonb_strip_nulls(doc || $${params.length}::jsonb)`);
    const changed = await tx.query(
      `UPDATE tickets SET ${sets.join(', ')}, version = version + 1, updated_at = now() WHERE org_id = $1 AND id = $2 AND version = $3`, params);
    if (changed.rowCount === 0) throw new ConflictException({ code: 'conflict', message: 'Someone changed this ticket since you opened it. Reload it and try again.' });
    await this.audit.record({ actor, orgId, action: 'ticket.update', outcome: 'ok', sourceIp: ip, detail: { ticketId: id, fields: Object.keys(changes).join(','), ...viaDetail(via) } }, tx);
    return this.read(tx, orgId, id);
  }

  /** Adds a comment. The author and the time are the server's; it takes no version, so it never fails because the title was edited meanwhile. */
  async addComment(orgId: string, id: number, body: CommentBody, { actor, name, ip }: Caller): Promise<TicketOut> {
    const row = await this.db.transaction(async tx => {
      const comments = await this.lockedComments(tx, orgId, id);
      if (comments.length >= COMMENTS_MAX) throw new BadRequestException({ code: 'invalid_input', message: 'Some fields need attention.', fields: { content: 'This ticket has the most comments it can hold.' } });
      const made = buildComment({ id: actor, name }, cleanRichText(body.content), new Date(), await this.fileRefs(tx, orgId, id, body.attachmentIds) ?? []);
      await this.saveComments(tx, orgId, id, [...comments, made]);
      await this.audit.record({ actor, orgId, action: 'ticket.comment.create', outcome: 'ok', sourceIp: ip, detail: { ticketId: id, commentId: made.id } }, tx);
      return this.read(tx, orgId, id);
    });
    return this.commented(orgId, row, 'comment_create');
  }

  /** Changes the text of a comment: its author may, and for one with no author, someone who manages the space. */
  async editComment(orgId: string, id: number, commentId: string, body: CommentBody, { actor, ip, level }: Caller): Promise<TicketOut> {
    const row = await this.db.transaction(async tx => {
      const comments = await this.lockedComments(tx, orgId, id);
      const found = comments.find(c => c.id === commentId);
      if (!found) throw new NotFoundException('Not found.');
      if (!canEditComment(found, actor, level)) throw new ForbiddenException('Only the author of a comment can change it.');
      const files = await this.fileRefs(tx, orgId, id, body.attachmentIds);
      const edited = { ...found, content: cleanRichText(body.content), updatedAt: new Date().toISOString(), ...(files ? { attachments: files } : {}) };
      if (files?.length === 0) delete edited.attachments;
      await this.saveComments(tx, orgId, id, comments.map(c => (c === found ? edited : c)));
      await this.audit.record({ actor, orgId, action: 'ticket.comment.update', outcome: 'ok', sourceIp: ip, detail: { ticketId: id, commentId } }, tx);
      return this.read(tx, orgId, id);
    });
    return this.commented(orgId, row, 'comment_update');
  }

  /** The files a comment points at, or undefined when the request names none (an edit then keeps its list). A file that is not this ticket's confirmed one is refused without saying which. */
  private async fileRefs(tx: Queryable, orgId: string, ticketId: number, ids: string[] | undefined): Promise<FileRef[] | undefined> {
    if (ids === undefined) return undefined;
    const refs = await this.files.refsOf(tx, orgId, ticketId, ids);
    if (!refs) throw new BadRequestException({ code: 'invalid_input', message: 'A file is not on this ticket.', fields: { attachmentIds: 'A file is not on this ticket.' } });
    return refs;
  }

  private async commented(orgId: string, row: Row, action: string): Promise<TicketOut> {
    this.metrics.inc('ticket_writes_total', { action });
    await this.changes.publish(orgId, { kind: 'ticket', spaceId: Number(row.space_id) });
    return out(row);
  }

  /** The comments of a ticket, with its row locked so two people commenting at once both keep theirs. */
  private async lockedComments(tx: Queryable, orgId: string, id: number): Promise<StoredComment[]> {
    const rows = await tx.query<{ comments: StoredComment[] | null }>("SELECT doc->'comments' AS comments FROM tickets WHERE org_id = $1 AND id = $2 FOR UPDATE", [orgId, id]);
    if (!rows.rows[0]) throw new NotFoundException('Not found.');
    return rows.rows[0].comments ?? [];
  }

  private async saveComments(tx: Queryable, orgId: string, id: number, comments: unknown[]): Promise<void> {
    await tx.query('UPDATE tickets SET doc = doc || $3::jsonb, version = version + 1, updated_at = now() WHERE org_id = $1 AND id = $2', [orgId, id, JSON.stringify({ comments })]);
  }

  async remove(orgId: string, id: number, actor: string, version: number, ip: string): Promise<void> {
    const { paths, spaceId } = await this.db.transaction(tx => this.drop(tx, orgId, id, version, { actor, ip }));
    await this.files.removeFiles(paths);
    this.metrics.inc('ticket_writes_total', { action: 'delete' });
    await this.changes.publish(orgId, { kind: 'ticket', spaceId });
  }

  /** Deletes a ticket in the caller's transaction and says which stored files were its, for the caller to remove once it has committed. */
  async drop(tx: Queryable, orgId: string, id: number, version: number, { actor, ip, via }: Pick<Caller, 'actor' | 'ip' | 'via'>): Promise<{ paths: string[]; spaceId: number | null }> {
    const paths = await this.files.pathsOf(tx, orgId, id);
    const spaceId = Number((await tx.query<{ space_id: string }>('SELECT space_id FROM tickets WHERE org_id = $1 AND id = $2', [orgId, id])).rows[0]?.space_id ?? NaN) || null;
    const gone = await tx.query('DELETE FROM tickets WHERE org_id = $1 AND id = $2 AND version = $3', [orgId, id, version]);
    if (gone.rowCount === 0) {
      if ((await tx.query('SELECT 1 FROM tickets WHERE org_id = $1 AND id = $2', [orgId, id])).rowCount === 0) throw new NotFoundException('Not found.');
      throw new ConflictException({ code: 'conflict', message: 'Someone changed this ticket since you opened it. Reload it and try again.' });
    }
    await this.audit.record({ actor, orgId, action: 'ticket.delete', outcome: 'ok', sourceIp: ip, detail: { ticketId: id, ...viaDetail(via) } }, tx);
    return { paths, spaceId };
  }

  /**
   * Puts a ticket back as it was: columns and the whole document, replacing what is there, so the history the server wrote is not touched up.
   * Only while it is still at `version` (the one the caller saw), and it gets a new version. A parent, epic or person that is gone since is left empty.
   * The status goes back under the same rule as a hand edit, so a person who may only move one step cannot undo into a status only Manage may set.
   */
  async restore(tx: Queryable, orgId: string, before: Restorable, version: number, { actor, ip, level, via }: Pick<Caller, 'actor' | 'ip' | 'level' | 'via'>): Promise<void> {
    const now = await tx.query<{ status: string }>('SELECT status FROM tickets WHERE org_id = $1 AND id = $2 AND version = $3', [orgId, before.id, version]);
    if (now.rows[0]) requireStatusMove(level, now.rows[0].status, before.status);
    const put = await tx.query(
      `UPDATE tickets SET parent_id = (SELECT id FROM tickets WHERE org_id = $1 AND id = $4), epic_id = (SELECT id FROM tickets WHERE org_id = $1 AND id = $5),
         type = $6, status = $7, priority = $8, title = $9, assignee_id = (SELECT id FROM users WHERE id = $10), rank = $11, doc = $12::jsonb, version = version + 1, updated_at = now()
       WHERE org_id = $1 AND id = $2 AND version = $3`,
      [orgId, before.id, version, before.parentId, before.epicId, before.type, before.status, before.priority, before.title, before.assigneeId, before.rank, JSON.stringify(before.doc)]);
    if (put.rowCount === 0) throw new ConflictException({ code: 'conflict', message: 'Someone changed this ticket since you opened it. Reload it and try again.' });
    await this.audit.record({ actor, orgId, action: 'ticket.update', outcome: 'ok', sourceIp: ip, detail: { ticketId: before.id, fields: 'restore', ...viaDetail(via) } }, tx);
  }

  private async read(at: Queryable, orgId: string, id: number): Promise<Row> {
    const rows = await at.query<Row>(`${SELECT} WHERE t.org_id = $1 AND t.id = $2`, [orgId, id]);
    if (!rows.rows[0]) throw new NotFoundException('Not found.');
    return rows.rows[0];
  }

  /** A person given a ticket must be someone the space may be assigned to; null or nothing means no one. */
  private async requireAssignable(at: Queryable, orgId: string, spaceId: number, userId: string | null | undefined): Promise<void> {
    if (!userId) return;
    if (!(await isAssignable(at, orgId, spaceId, userId))) {
      throw new BadRequestException({ code: 'invalid_input', message: 'Some fields need attention.', fields: { assigneeId: 'This person cannot be given tickets of this space.' } });
    }
  }

  /** A parent or an epic must be a ticket of the same space (and so of the same organisation), and never the ticket itself. */
  private async requireInSpace(at: Queryable, orgId: string, spaceId: number, ids: (number | undefined)[], self?: number): Promise<void> {
    const wanted = [...new Set(ids.filter((v): v is number => typeof v === 'number'))];
    if (wanted.length === 0) return;
    if (self !== undefined && wanted.includes(self)) throw new BadRequestException({ code: 'invalid_input', message: 'A ticket cannot be its own parent.', fields: { parentId: 'A ticket cannot be its own parent.' } });
    const found = await at.query('SELECT 1 FROM tickets WHERE org_id = $1 AND space_id = $2 AND id = ANY($3::bigint[])', [orgId, spaceId, wanted]);
    if (found.rowCount !== wanted.length) throw new BadRequestException({ code: 'invalid_input', message: 'The parent or epic is not a ticket of this space.', fields: { parentId: 'Not a ticket of this space.' } });
  }
}

/** Splits the fields of a request into the ones that are columns and the ones that go in the document. */
function split(input: Record<string, unknown>): { columns: Record<string, unknown>; doc: Record<string, unknown> } {
  const columns: Record<string, unknown> = {}; const doc: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(input)) {
    if (value === undefined) continue;
    if (isColumnField(name)) columns[name] = value; else doc[name] = value;
  }
  return { columns, doc };
}
