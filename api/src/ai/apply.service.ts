import { randomUUID } from 'node:crypto';
import type { ZodType } from 'zod';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AccessService, type Level } from '../access/access.service';
import type { Me } from '../auth/auth.service';
import type { Queryable } from '../db/db.service';
import { ChangesService } from '../realtime/changes.service';
import { MetricsService } from '../observability/metrics.service';
import { initialsOf } from '../tickets/serverOwned';
import { must } from '../common/must';
import { createTicketSchema, updateTicketSchema, type CreateTicket, type UpdateTicket } from '../tickets/schemas';
import { parse } from '../tickets/tickets.controller';
import { TicketsService, type Caller, type TicketOut } from '../tickets/tickets.service';
import type { ProposedChange } from './actions';
import { editedKeys, namedKeys, PreviewConflict } from './preview';
import type { Claimed } from './previews.service';

/** A ticket as it was before Viva's changes (columns and document), so an undo can put it back. */
export interface BeforeRow {
  id: number; key: string; spaceId: number; version: number; parentId: number | null; epicId: number | null; type: string; status: string;
  priority: string; title: string; assigneeId: string | null; rank: number; doc: Record<string, unknown>;
}
/** What a confirmed preview did, for the audit, the notes to open pages and (slice 4) the undo: `before` for edited tickets, the final version of each, and the tickets made. */
export interface Applied {
  /** How many of the preview's changes ran. */
  changes: number;
  before: BeforeRow[];
  created: { id: number; key: string; spaceId: number }[];
  updated: { id: number; key: string; spaceId: number; version: number }[];
  spaceIds: number[];
}
export interface ApplyInput { me: Me; orgId: string; ip: string; preview: Claimed }

interface TicketRow {
  id: string; space_id: string; key: string; parent_id: string | null; epic_id: string | null; type: string; status: string; priority: string;
  title: string; assignee_id: string | null; rank: number; doc: Record<string, unknown>; version: number;
}
const toBefore = (r: TicketRow): BeforeRow => ({
  id: Number(r.id), key: r.key, spaceId: Number(r.space_id), version: r.version, parentId: r.parent_id === null ? null : Number(r.parent_id), epicId: r.epic_id === null ? null : Number(r.epic_id),
  type: r.type, status: r.status, priority: r.priority, title: r.title, assigneeId: r.assignee_id, rank: r.rank, doc: r.doc,
});

/** What is known of each ticket as the changes run: the stored row to begin with, then the answer of each write. */
interface Live { id: number; spaceId: number; version: number; subtasks: unknown[] }

/** Applies a confirmed preview through the same ticket service, access check and rules as a person editing by hand. All of it, in the caller's transaction, or none. */
@Injectable()
export class AiApplyService {
  private readonly access: AccessService;
  private readonly tickets: TicketsService;
  private readonly changes: ChangesService;
  private readonly metrics: MetricsService;

  constructor(@Inject(AccessService) access: AccessService, @Inject(TicketsService) tickets: TicketsService, @Inject(ChangesService) changes: ChangesService, @Inject(MetricsService) metrics: MetricsService) {
    this.access = access;
    this.tickets = tickets;
    this.changes = changes;
    this.metrics = metrics;
  }

  async apply(tx: Queryable, { me, orgId, ip, preview }: ApplyInput): Promise<Applied> {
    const rows = await this.read(tx, orgId, namedKeys(preview.changes));
    const made = await this.spacesOfNew(tx, orgId, preview.changes);
    const live = new Map([...rows].map(([key, r]) => [key, { id: Number(r.id), spaceId: Number(r.space_id), version: r.version, subtasks: Array.isArray(r.doc.subtasks) ? r.doc.subtasks : [] }]));
    const spaceIds = [...new Set([...live.values()].map(l => l.spaceId).concat([...made.values()]))];
    const levels = await this.authorise(me, orgId, spaceIds);
    this.requireUnchanged(preview, rows);
    const applied: Applied = { changes: preview.changes.length, before: [], created: [], updated: [], spaceIds };
    for (const change of preview.changes) {
      const spaceId = change.kind === 'create_ticket' ? must(made.get(change.spaceKey)) : must(live.get(change.ticket)).spaceId;
      const caller: Caller = { actor: me.user.id, name: me.user.name, ip, level: must(levels.get(spaceId)), via: { source: 'viva', previewId: preview.id } };
      await this.one({ tx, orgId, caller, change, live, applied, spaceId });
    }
    applied.before = [...new Set(preview.changes.flatMap(c => (c.kind === 'create_ticket' ? [] : [c.ticket])))].map(k => toBefore(must(rows.get(k))));
    return applied;
  }

  /** Tells open pages what changed, once per space, and counts the writes. Called after the transaction has committed, never inside it. */
  async announce(orgId: string, applied: Applied): Promise<void> {
    this.metrics.inc('ticket_writes_total', { action: 'create' }, applied.created.length);
    this.metrics.inc('ticket_writes_total', { action: 'update' }, applied.updated.length);
    await this.changes.publishMany(applied.spaceIds.map(spaceId => ({ orgId, change: { kind: 'ticket', spaceId } })));
  }

  /** Every ticket the preview names, locked until the transaction ends so nobody changes one between the version check and the write. */
  private async read(tx: Queryable, orgId: string, keys: string[]): Promise<Map<string, TicketRow>> {
    const found = await tx.query<TicketRow>(
      `SELECT id, space_id, key, parent_id, epic_id, type, status, priority, title, assignee_id, rank, doc, version FROM tickets
        WHERE org_id = $1 AND key = ANY($2::text[]) ORDER BY id FOR UPDATE`, [orgId, keys]);
    return new Map(found.rows.map(r => [r.key, r]));
  }

  /** The id of the space each new ticket goes in, by its key. A space that is gone is "not found". */
  private async spacesOfNew(tx: Queryable, orgId: string, changes: ProposedChange[]): Promise<Map<string, number>> {
    const wanted = [...new Set(changes.flatMap(c => (c.kind === 'create_ticket' ? [c.spaceKey] : [])))];
    const found = await tx.query<{ id: string; key: string }>('SELECT id, key FROM spaces WHERE org_id = $1 AND key = ANY($2::text[])', [orgId, wanted]);
    if (found.rows.length !== wanted.length) throw new NotFoundException('Not found.');
    return new Map(found.rows.map(s => [s.key, Number(s.id)]));
  }

  /** The same check the ticket routes make: Edit on the ticket's space, for the person confirming, as they are now. */
  private async authorise(me: Me, orgId: string, spaceIds: number[]): Promise<Map<number, Level>> {
    const levels = await Promise.all(spaceIds.map(id => this.access.require(me, orgId, 'space', id, 'edit')));
    return new Map(spaceIds.map((id, i) => [id, levels[i]]));
  }

  private requireUnchanged(preview: Claimed, rows: Map<string, TicketRow>): void {
    const changed = editedKeys(preview.changes).filter(k => rows.has(k) && rows.get(k)?.version !== preview.baseVersions[k]);
    const gone = namedKeys(preview.changes).filter(k => !rows.has(k));
    if (changed.length + gone.length > 0) throw new PreviewConflict([...new Set([...changed, ...gone])]);
  }

  private async one(o: { tx: Queryable; orgId: string; caller: Caller; change: ProposedChange; live: Map<string, Live>; applied: Applied; spaceId: number }): Promise<void> {
    const { tx, orgId, caller, change, live, applied, spaceId } = o;
    if (change.kind === 'create_ticket') {
      const parent = change.parentKey ? must(live.get(change.parentKey)) : undefined;
      const made = await this.tickets.create(orgId, spaceId, parse(createTicketSchema, newTicket(change, caller, parent?.id)), caller, tx);
      applied.created.push({ id: made.id, key: made.key, spaceId });
      return;
    }
    const known = must(live.get(change.ticket));
    const body = change.kind === 'set_status' ? { version: known.version, status: change.status } : { version: known.version, subtasks: [...known.subtasks, ...newSubtasks(change.titles)] };
    let done: TicketOut;
    try { done = await this.tickets.update(orgId, known.id, parse<UpdateTicket>(updateTicketSchema as ZodType<UpdateTicket>, body), caller, tx); } catch (e) {
      throw e instanceof ConflictException ? new PreviewConflict([change.ticket]) : e;
    }
    live.set(change.ticket, { ...known, version: done.version, subtasks: Array.isArray(done.subtasks) ? done.subtasks : known.subtasks });
    applied.updated = [...applied.updated.filter(u => u.key !== change.ticket), { id: known.id, key: change.ticket, spaceId, version: done.version }];
  }
}

/** The server's defaults for a ticket Viva makes: To Do, medium priority, no text; the reporter and history are written by the ticket service. */
function newTicket(change: Extract<ProposedChange, { kind: 'create_ticket' }>, caller: Caller, parentId: number | undefined): CreateTicket {
  return {
    title: change.title, type: change.type, status: 'todo', priority: 'medium', rank: Date.now(), description: '', reporter: caller.name, reporterInitials: initialsOf(caller.name),
    labels: [], subtasks: [], comments: [], activity: [], linkedIssues: [], watchers: [], ...(parentId === undefined ? {} : { parentId }),
  };
}

const newSubtasks = (titles: string[]) => titles.map(title => ({ id: randomUUID(), title, completed: false, createdAt: new Date().toISOString() }));
