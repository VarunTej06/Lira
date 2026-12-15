import { BlobSASPermissions, BlobServiceClient, SASProtocol, StorageSharedKeyCredential, generateBlobSASQueryParameters, type UserDelegationKey } from '@azure/storage-blob';
import { ManagedIdentityCredential } from './managedIdentity';

/** A short-lived address the browser uses directly, so file bytes never pass through the API or the database. */
export interface SignedUrl { url: string; expiresAt: Date }

/** What the API needs from file storage. The real one is Azure Blob Storage; tests use a copy in memory. */
export interface BlobStore {
  /** Address the browser sends the file to (an HTTP PUT). It allows writing this one path and nothing else. */
  uploadUrl(path: string, ttlSeconds: number): Promise<SignedUrl>;
  /** Address the browser reads the file from. `filename` makes the browser download it instead of showing it as a page. */
  downloadUrl(path: string, ttlSeconds: number, filename: string, contentType: string): Promise<SignedUrl>;
  /** The size of the stored file, or null when nothing was uploaded. */
  size(path: string): Promise<number | null>;
  /** The first `bytes` bytes of the stored file, or null when nothing was uploaded. */
  head(path: string, bytes: number): Promise<Buffer | null>;
  remove(path: string): Promise<void>;
}

export const BLOB_STORE = Symbol('BLOB_STORE');

/** The value for Content-Disposition: always an attachment, with the name encoded so it cannot end the header early. */
export const attachmentDisposition = (filename: string): string => `attachment; filename*=UTF-8''${encodeURIComponent(filename).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;

const DELEGATION_LIFETIME_MS = 60 * 60_000;
const DELEGATION_RENEW_MS = 10 * 60_000; // a link signed with a key that is about to end would outlive it

/** Signs with the account key when one is given; otherwise with the app's managed identity, through a user delegation key. */
export class AzureBlobStore implements BlobStore {
  private readonly credential: StorageSharedKeyCredential | null;
  private readonly service: BlobServiceClient;

  private readonly account: string;
  private readonly container: string;
  private readonly now: () => Date;
  private delegation: UserDelegationKey | null = null;
  private pendingDelegation: Promise<UserDelegationKey> | null = null;

  constructor(account: string, key: string | undefined, container: string, now: () => Date = () => new Date(), identity: ManagedIdentityCredential = new ManagedIdentityCredential()) {
    this.account = account;
    this.container = container;
    this.now = now;
    this.credential = key ? new StorageSharedKeyCredential(account, key) : null;
    this.service = new BlobServiceClient(`https://${account}.blob.core.windows.net`, this.credential ?? identity);
  }

  /** One key shared by all callers: a burst of uploads asks Azure once, not once each. */
  private userDelegationKey(): Promise<UserDelegationKey> {
    const now = this.now().getTime();
    if (this.delegation && this.delegation.signedExpiresOn.getTime() - DELEGATION_RENEW_MS > now) return Promise.resolve(this.delegation);
    this.pendingDelegation ??= this.service.getUserDelegationKey(new Date(now - 60_000), new Date(now + DELEGATION_LIFETIME_MS))
      .then(key => { this.delegation = key; return key; })
      .finally(() => { this.pendingDelegation = null; });
    return this.pendingDelegation;
  }

  private async sign(path: string, permissions: string, ttlSeconds: number, extra: { contentDisposition?: string; contentType?: string } = {}): Promise<SignedUrl> {
    const startsOn = new Date(this.now().getTime() - 60_000); // a minute back, so a small clock difference does not refuse a fresh link
    const expiresAt = new Date(this.now().getTime() + ttlSeconds * 1000);
    const values = { containerName: this.container, blobName: path, permissions: BlobSASPermissions.parse(permissions), startsOn, expiresOn: expiresAt, protocol: SASProtocol.Https, ...extra };
    const token = (this.credential ? generateBlobSASQueryParameters(values, this.credential) : generateBlobSASQueryParameters(values, await this.userDelegationKey(), this.account)).toString();
    return { url: `https://${this.account}.blob.core.windows.net/${this.container}/${path.split('/').map(encodeURIComponent).join('/')}?${token}`, expiresAt };
  }

  uploadUrl(path: string, ttlSeconds: number): Promise<SignedUrl> { return this.sign(path, 'cw', ttlSeconds); }

  downloadUrl(path: string, ttlSeconds: number, filename: string, contentType: string): Promise<SignedUrl> {
    return this.sign(path, 'r', ttlSeconds, { contentDisposition: attachmentDisposition(filename), contentType });
  }

  async size(path: string): Promise<number | null> {
    try { return (await this.service.getContainerClient(this.container).getBlobClient(path).getProperties()).contentLength ?? null; }
    catch (error) { if ((error as { statusCode?: number }).statusCode === 404) return null; throw error; }
  }

  async head(path: string, bytes: number): Promise<Buffer | null> {
    try { return await this.service.getContainerClient(this.container).getBlobClient(path).downloadToBuffer(0, bytes); }
    catch (error) { if ((error as { statusCode?: number }).statusCode === 404) return null; throw error; }
  }

  async remove(path: string): Promise<void> {
    await this.service.getContainerClient(this.container).getBlobClient(path).deleteIfExists();
  }
}
