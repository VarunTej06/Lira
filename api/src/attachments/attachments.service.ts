import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { DbService, type Queryable } from '../db/db.service';
import { MetricsService } from '../observability/metrics.service';
import { matchesDeclaredType } from './file-signature';
import { logLine } from '../observability/log';
import { BLOB_STORE, type BlobStore, type SignedUrl } from './blob-store';
import { IMAGE_TYPES, type RequestUpload } from './schemas';
import { must } from '../common/must';
import type { FileRef } from '../tickets/serverOwned';

/** pending: upload address issued; scanning: confirmed, waiting for the malware scan; then clean, blocked (malware found) or scan_failed (could not be checked). */
export type AttachmentStatus = 'pending' | 'scanning' | 'clean' | 'blocked' | 'scan_failed';
export interface AttachmentOut { id: string; ticketId: number; name: string; size: number; type: string; createdAt: string; status: AttachmentStatus }
export interface UploadOut { attachment: AttachmentOut; upload: { url: string; method: 'PUT'; headers: Record<string, string>; expiresAt: string } }

interface Row { id: string; ticket_id: string; name: string; size: string; content_type: string; blob_path: string; created_at: Date; status: AttachmentStatus }

const COLUMNS = 'id, ticket_id, name, size, content_type, blob_path, created_at, status';
const out = (r: Row): AttachmentOut => ({ id: r.id, ticketId: Number(r.ticket_id), name: r.name, size: Number(r.size), type: r.content_type, createdAt: r.created_at.toISOString(), status: r.status });

const UPLOAD_SECONDS = 600;
const DOWNLOAD_SECONDS = 300;
/** Why a file that is not clean cannot be downloaded. */
const NOT_DOWNLOADABLE: Record<'scanning' | 'blocked' | 'scan_failed', string> = {
  scanning: 'This file is still being checked.', blocked: 'This file was blocked: malware was found.', scan_failed: 'This file could not be checked.',
};
/** A ticket holds at most this many files, counting ones still being uploaded, so a loop cannot fill the storage. */
const MAX_PER_TICKET = 50;
/** How much of the start of a file is read to check it is what it was declared as. */
const SIGNATURE_BYTES = 16;

@Injectable()
export class AttachmentsService {
  private readonly db: DbService;
  private readonly audit: AuditService;
  private readonly metrics: MetricsService;
  private readonly store: BlobStore | null;

  constructor(@Inject(DbService) db: DbService, @Inject(AuditService) audit: AuditService, @Inject(MetricsService) metrics: MetricsService, @Inject(BLOB_STORE) store: BlobStore | null) {
    this.db = db;
    this.audit = audit;
    this.metrics = metrics;
    this.store = store;
  }

  private storage(): BlobStore {
    if (!this.store) throw new ServiceUnavailableException({ code: 'unavailable', message: 'File storage is not set up on this server.' });
    return this.store;
  }

  /** A failure to sign (the storage identity or its key cannot be had) is a plain 503; the log says which kind of error, never what it carried. */
  private async signed(make: () => Promise<SignedUrl>): Promise<SignedUrl> {
    try { return await make(); }
    catch (error) {
      logLine('error', 'attachment link signing failed', { error: error instanceof Error ? error.name : 'unknown' });
      throw new ServiceUnavailableException({ code: 'unavailable', message: 'File storage is not reachable right now. Try again shortly.' });
    }
  }

  /** Hands out the upload address. The row stays "pending" until the file is confirmed, and the path comes from ids, never from the name. */
  async request(orgId: string, ticketId: number, actor: string, input: RequestUpload): Promise<UploadOut> {
    const store = this.storage();
    const row = await this.db.transaction(async tx => {
      if ((await tx.query('SELECT 1 FROM tickets WHERE org_id = $1 AND id = $2 FOR SHARE', [orgId, ticketId])).rowCount === 0) throw new NotFoundException('Not found.');
      const count = await tx.query<{ n: string }>('SELECT count(*) AS n FROM attachments WHERE org_id = $1 AND ticket_id = $2', [orgId, ticketId]);
      if (Number(count.rows[0].n) >= MAX_PER_TICKET) throw new ConflictException({ code: 'too_many_files', message: `A ticket can hold at most ${MAX_PER_TICKET} files.` });
      const made = await tx.query<Row>(
        `INSERT INTO attachments (org_id, ticket_id, name, size, content_type, blob_path, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${COLUMNS}`,
        [orgId, ticketId, input.name, input.size, input.type, `${orgId}/${ticketId}/${randomUUID()}`, actor]);
      return made.rows[0];
    });
    const signed = await this.signed(() => store.uploadUrl(row.blob_path, UPLOAD_SECONDS));
    return { attachment: out(row), upload: { url: signed.url, method: 'PUT', headers: { 'x-ms-blob-type': 'BlockBlob', 'Content-Type': input.type }, expiresAt: signed.expiresAt.toISOString() } };
  }

  /** Sends the file to the malware scan once the server has seen it in storage with the size that was declared. Anything else is removed. A download stays refused until the scan says the file is clean. */
  async confirm(orgId: string, id: string, actor: string, ip: string): Promise<AttachmentOut> {
    const store = this.storage();
    const found = await this.db.query<Row>(`SELECT ${COLUMNS} FROM attachments WHERE org_id = $1 AND id = $2`, [orgId, id]);
    const row = found.rows[0];
    if (!row) throw new NotFoundException('Not found.');
    const stored = await store.size(row.blob_path);
    if (stored === null) throw new ConflictException({ code: 'not_uploaded', message: 'The file has not arrived yet. Upload it, then confirm.' });
    if (stored !== Number(row.size)) {
      await this.discard(orgId, id, row.blob_path);
      throw new ConflictException({ code: 'size_mismatch', message: 'The uploaded file is not the size that was declared, so it was removed.' });
    }
    const start = await store.head(row.blob_path, SIGNATURE_BYTES);
    if (!start || !matchesDeclaredType(row.content_type, start)) {
      await this.discard(orgId, id, row.blob_path);
      await this.audit.record({ actor, orgId, action: 'attachment.add', outcome: 'denied', sourceIp: ip, detail: { attachmentId: id, ticketId: Number(row.ticket_id), reason: 'content_mismatch' } });
      throw new ConflictException({ code: 'content_mismatch', message: 'The file is not the kind it was declared as, so it was removed.' });
    }
    // Only a pending row moves on. A repeated confirm, or a scan result that came before it, leaves the status as it is.
    const moved = await this.db.transaction(async tx => {
      const up = await tx.query("UPDATE attachments SET status = 'scanning', confirmed_at = now() WHERE org_id = $1 AND id = $2 AND status = 'pending' RETURNING status", [orgId, id]);
      if (up.rowCount === 0) return false;
      await this.audit.record({ actor, orgId, action: 'attachment.add', outcome: 'ok', sourceIp: ip, detail: { attachmentId: id, ticketId: Number(row.ticket_id), size: Number(row.size), type: row.content_type } }, tx);
      return true;
    });
    if (moved) this.metrics.inc('attachment_writes_total', { action: 'add' });
    const now = await this.db.query<Row>(`SELECT ${COLUMNS} FROM attachments WHERE org_id = $1 AND id = $2`, [orgId, id]);
    return out(must(now.rows[0]));
  }

  /** Drops a refused upload: the stored file and its row do not depend on each other, so both go at once. */
  private async discard(orgId: string, id: string, path: string): Promise<void> {
    await Promise.all([must(this.store).remove(path), this.db.query('DELETE FROM attachments WHERE org_id = $1 AND id = $2', [orgId, id])]);
  }

  /** The ticket an attachment belongs to, for deciding access. */
  async ticketOf(orgId: string, id: string): Promise<number> {
    const rows = await this.db.query<{ ticket_id: string }>('SELECT ticket_id FROM attachments WHERE org_id = $1 AND id = $2', [orgId, id]);
    if (!rows.rows[0]) throw new NotFoundException('Not found.');
    return Number(rows.rows[0].ticket_id);
  }

  async list(orgId: string, ticketId: number): Promise<AttachmentOut[]> {
    if ((await this.db.query('SELECT 1 FROM tickets WHERE org_id = $1 AND id = $2', [orgId, ticketId])).rowCount === 0) throw new NotFoundException('Not found.');
    const rows = await this.db.query<Row>(`SELECT ${COLUMNS} FROM attachments WHERE org_id = $1 AND ticket_id = $2 AND status <> 'pending' ORDER BY created_at`, [orgId, ticketId]);
    return rows.rows.map(out);
  }

  /** A short-lived link. It always downloads: only the picture types are sent with their own type, so nothing runs as a page. */
  async download(orgId: string, id: string): Promise<{ url: string; expiresAt: string }> {
    const store = this.storage();
    const found = await this.db.query<Row>(`SELECT ${COLUMNS} FROM attachments WHERE org_id = $1 AND id = $2`, [orgId, id]);
    const row = found.rows[0];
    if (!row || row.status === 'pending') throw new NotFoundException('Not found.');
    if (row.status !== 'clean') throw new ConflictException({ code: `file_${row.status}`, message: NOT_DOWNLOADABLE[row.status] });
    const signed = await this.signed(() => store.downloadUrl(row.blob_path, DOWNLOAD_SECONDS, row.name, IMAGE_TYPES.includes(row.content_type) ? row.content_type : 'application/octet-stream'));
    this.metrics.inc('attachment_reads_total');
    return { url: signed.url, expiresAt: signed.expiresAt.toISOString() };
  }

  async remove(orgId: string, id: string, actor: string, ip: string): Promise<void> {
    const store = this.storage();
    const path = await this.db.transaction(async tx => {
      const gone = await tx.query<Row>('DELETE FROM attachments WHERE org_id = $1 AND id = $2 RETURNING blob_path, ticket_id', [orgId, id]);
      if (!gone.rows[0]) throw new NotFoundException('Not found.');
      await this.audit.record({ actor, orgId, action: 'attachment.delete', outcome: 'ok', sourceIp: ip, detail: { attachmentId: id, ticketId: Number(gone.rows[0].ticket_id) } }, tx);
      return gone.rows[0].blob_path;
    });
    await store.remove(path);
    this.metrics.inc('attachment_writes_total', { action: 'delete' });
  }

  /**
   * The confirmed files of this ticket that are being checked or are clean (and no other ticket or organisation) among `ids`, in the order given; null when any is not one.
   * One query, so a comment can point at its files without a lookup per file.
   */
  async refsOf(at: Queryable, orgId: string, ticketId: number, ids: string[]): Promise<FileRef[] | null> {
    if (ids.length === 0) return [];
    const rows = await at.query<Row>(
      `SELECT ${COLUMNS} FROM attachments WHERE org_id = $1 AND ticket_id = $2 AND status IN ('scanning', 'clean') AND id = ANY($3::uuid[])`, [orgId, ticketId, ids]);
    const byId = new Map(rows.rows.map(r => [r.id, r]));
    if (byId.size !== ids.length) return null;
    return ids.map(id => { const { name, size, type, createdAt } = out(must(byId.get(id))); return { id, name, size, type, createdAt }; });
  }

  /** The stored paths of the files of one ticket. Read before the rows are deleted by the cascade. */
  async pathsOf(at: Queryable, orgId: string, ticketId: number): Promise<string[]> {
    const rows = await at.query<{ blob_path: string }>('SELECT blob_path FROM attachments WHERE org_id = $1 AND ticket_id = $2', [orgId, ticketId]);
    return rows.rows.map(r => r.blob_path);
  }

  /** Removes stored files after their rows are gone. A file that cannot be removed is only logged by the store; the row is already deleted. */
  async removeFiles(paths: string[]): Promise<void> {
    if (!this.store) return;
    await Promise.allSettled(paths.map(path => must(this.store).remove(path)));
  }

  /** Deletes uploads requested but never confirmed within a day, in every organisation, then their stored files. Returns how many. */
  async removeAbandoned(): Promise<number> {
    const gone = await this.db.query<{ blob_path: string }>("DELETE FROM attachments WHERE status = 'pending' AND created_at < now() - interval '1 day' RETURNING blob_path");
    await this.removeFiles(gone.rows.map(r => r.blob_path));
    return gone.rows.length;
  }
}
