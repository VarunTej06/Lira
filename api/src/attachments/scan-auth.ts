import { Inject, Injectable } from '@nestjs/common';
import type { Jwk } from '../auth/google-id-token';
import { CONFIG, type Config } from '../config';
import { must } from '../common/must';
import { keyIdOf, verifyEntraToken } from './entra-token';

/** How the keys are fetched; a test replaces it so nothing reaches the network. */
export const SCAN_HTTP = Symbol('SCAN_HTTP');
export type ScanHttp = (url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

const TIMEOUT_MS = 5000;
const KEEP_MS = 60 * 60_000;
/** An unknown key id makes one refetch at most this often, so a caller inventing key ids cannot make this server call Microsoft over and over. */
const REFETCH_MS = 60_000;

/** Who may report a scan result: the one managed identity of the scan function, proved by an Entra access token. */
@Injectable()
export class ScanAuth {
  private readonly config: Config;
  private readonly http: ScanHttp;
  private keys: { list: Jwk[]; fetchedAt: number } | null = null;

  constructor(@Inject(CONFIG) config: Config, @Inject(SCAN_HTTP) http: ScanHttp) {
    this.config = config;
    this.http = http;
  }

  /** False when the three settings are not all present: the route then does not exist. */
  get configured(): boolean { return this.config.scan !== undefined; }

  /** Whether the Authorization header carries a good token. False for anything else, with no reason given. */
  async allows(authorization: string | undefined, now = Date.now()): Promise<boolean> {
    const scan = this.config.scan;
    const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(authorization ?? '')?.[1];
    if (!scan || !token) return false;
    const kid = keyIdOf(token);
    if (!kid) return false;
    let list = await this.signingKeys(now, false);
    if (!list.some(k => k.kid === kid)) list = await this.signingKeys(now, true);
    return verifyEntraToken(token, { tenant: scan.tenantId, audience: scan.audience, principalId: scan.principalId, keys: list, now });
  }

  private async signingKeys(now: number, refresh: boolean): Promise<Jwk[]> {
    const known = this.keys;
    if (known && (refresh ? now - known.fetchedAt < REFETCH_MS : now - known.fetchedAt < KEEP_MS)) return known.list;
    const url = `https://login.microsoftonline.com/${must(this.config.scan).tenantId}/discovery/v2.0/keys`;
    try {
      const res = await this.http(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      const body = (await res.json()) as { keys?: Jwk[] } | null;
      if (!res.ok || !Array.isArray(body?.keys)) return known?.list ?? [];
      this.keys = { list: body.keys, fetchedAt: now };
      return body.keys;
    } catch {
      return known?.list ?? []; // unreachable or too slow: the last known keys, or none, and then every token fails its check
    }
  }
}
