import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { DbService } from '../db/db.service';
import { logLine } from '../observability/log';
import { MetricsService } from '../observability/metrics.service';
import { ChangesService } from '../realtime/changes.service';
import { STATUS_FOR_VERDICT, type ScanResult } from './schemas';

/** How long a file may stay "scanning", counted from its confirm. A result that comes later still replaces "scan_failed". */
const SCAN_SECONDS = 60;
/** The most blocked files the Owner and Admin list shows. */
const BLOCKED_LIST = 50;

export interface BlockedOut { id: string; ticketId: number; name: string; scannedAt: string | null; createdBy: string | null }

/** What the malware scan found, and what follows from it. The scan function is the only caller of `apply`. */
@Injectable()
export class ScanService {
  private readonly db: DbService;
  private readonly audit: AuditService;
  private readonly metrics: MetricsService;
  private readonly changes: ChangesService;

  constructor(@Inject(DbService) db: DbService, @Inject(AuditService) audit: AuditService, @Inject(MetricsService) metrics: MetricsService, @Inject(ChangesService) changes: ChangesService) {
    this.db = db;
    this.audit = audit;
    this.metrics = metrics;
    this.changes = changes;
  }

  /**
   * Records one verdict. The row is found by its stored path, locked and changed in one statement. Only a file that is waiting
   * for its scan changes; a file that already has its answer is left alone, because the event service delivers a result more than once.
   * The one exception is a late answer: "scan_failed" gives way to "clean" or "blocked", never to another "scan_failed".
   */
  async apply(input: ScanResult, ip: string): Promise<void> {
    const status = STATUS_FOR_VERDICT[input.verdict];
    const done = await this.db.transaction(async tx => {
      const found = await tx.query<{ id: string; org_id: string; ticket_id: string; space_id: string; changed: boolean }>(
        `WITH hit AS (
           SELECT a.id, a.org_id, a.ticket_id, a.status, t.space_id FROM attachments a JOIN tickets t ON t.id = a.ticket_id AND t.org_id = a.org_id
            WHERE a.blob_path = $1 FOR UPDATE OF a),
         moved AS (
           UPDATE attachments a SET status = $2, scanned_at = now() FROM hit WHERE a.id = hit.id AND (hit.status IN ('scanning', 'pending') OR (hit.status = 'scan_failed' AND $2::text <> 'scan_failed')) RETURNING a.id)
         SELECT hit.id, hit.org_id, hit.ticket_id, hit.space_id, (moved.id IS NOT NULL) AS changed FROM hit LEFT JOIN moved ON moved.id = hit.id`,
        [input.blobPath, status]);
      const row = found.rows[0];
      if (!row) throw new NotFoundException('Not found.');
      if (!row.changed) return null;
      await this.audit.record({ orgId: row.org_id, action: 'attachment.scan', outcome: 'ok', sourceIp: ip,
        detail: { attachmentId: row.id, ticketId: Number(row.ticket_id), verdict: input.verdict, eventId: input.eventId } }, tx);
      return row;
    });
    if (!done) return;
    this.metrics.inc('attachment_scans_total', { verdict: input.verdict });
    logLine('info', 'attachment scanned', { verdict: input.verdict, eventId: input.eventId, attachmentId: done.id });
    await this.changes.publish(done.org_id, { kind: 'attachment', spaceId: Number(done.space_id) });
  }

  /** Gives up on files that got no answer within a minute of their confirm: one statement for the change and its audit rows, one note per affected space. Returns how many. */
  async expireStale(): Promise<number> {
    const gone = await this.db.query<{ org_id: string; space_id: string }>(
      `WITH stale AS (
         UPDATE attachments a SET status = 'scan_failed', scanned_at = now() FROM tickets t
          WHERE t.id = a.ticket_id AND t.org_id = a.org_id AND a.status = 'scanning' AND a.confirmed_at < now() - make_interval(secs => $1)
          RETURNING a.id, a.org_id, a.ticket_id, t.space_id),
       logged AS (
         INSERT INTO audit_log (org_id, action, outcome, detail)
         SELECT org_id, 'attachment.scan', 'ok', jsonb_build_object('attachmentId', id, 'ticketId', ticket_id, 'verdict', 'timeout') FROM stale)
       SELECT org_id, space_id FROM stale`, [SCAN_SECONDS]);
    for (let i = 0; i < gone.rows.length; i++) this.metrics.inc('attachment_scans_total', { verdict: 'timeout' });
    const spaces = new Map(gone.rows.map(r => [`${r.org_id}/${r.space_id}`, r]));
    await this.changes.publishMany([...spaces.values()].map(r => ({ orgId: r.org_id, change: { kind: 'attachment' as const, spaceId: Number(r.space_id) } })));
    return gone.rows.length;
  }

  /** The most recent files the scan blocked in this organisation, for its Owner and Admin. The name of the person who added each is shown, never the file's contents. */
  async blocked(orgId: string): Promise<BlockedOut[]> {
    const rows = await this.db.query<{ id: string; ticket_id: string; name: string; scanned_at: Date | null; created_by: string | null }>(
      `SELECT a.id, a.ticket_id, a.name, a.scanned_at, u.name AS created_by FROM attachments a LEFT JOIN users u ON u.id = a.created_by
        WHERE a.org_id = $1 AND a.status = 'blocked' ORDER BY a.scanned_at DESC NULLS LAST, a.created_at DESC LIMIT $2`, [orgId, BLOCKED_LIST]);
    return rows.rows.map(r => ({ id: r.id, ticketId: Number(r.ticket_id), name: r.name, scannedAt: r.scanned_at?.toISOString() ?? null, createdBy: r.created_by }));
  }
}
