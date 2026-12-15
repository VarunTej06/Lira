import type { BlobStore, SignedUrl } from '../attachments/blob-store';

/** File storage in memory, for tests. `put` stands in for the browser sending the file to the upload address. */
export class MemoryBlobStore implements BlobStore {
  readonly files = new Map<string, number>();
  private readonly starts = new Map<string, Buffer>();
  readonly issued: { kind: 'upload' | 'download'; path: string; ttlSeconds: number; filename?: string; contentType?: string }[] = [];

  async uploadUrl(path: string, ttlSeconds: number): Promise<SignedUrl> {
    this.issued.push({ kind: 'upload', path, ttlSeconds });
    return { url: `memory://upload/${path}`, expiresAt: new Date(Date.now() + ttlSeconds * 1000) };
  }

  async downloadUrl(path: string, ttlSeconds: number, filename: string, contentType: string): Promise<SignedUrl> {
    this.issued.push({ kind: 'download', path, ttlSeconds, filename, contentType });
    return { url: `memory://download/${path}`, expiresAt: new Date(Date.now() + ttlSeconds * 1000) };
  }

  /** `size` is what the file weighs; `start` is its first bytes (empty when a test does not care about the content). */
  put(path: string, size: number, start: Buffer = Buffer.alloc(0)): void { this.files.set(path, size); this.starts.set(path, start); }
  async size(path: string): Promise<number | null> { return this.files.get(path) ?? null; }
  async head(path: string, bytes: number): Promise<Buffer | null> { return this.files.has(path) ? (this.starts.get(path) ?? Buffer.alloc(0)).subarray(0, bytes) : null; }
  async remove(path: string): Promise<void> { this.files.delete(path); this.starts.delete(path); }
}
