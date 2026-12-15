type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

const RESOURCE = 'https://storage.azure.com/';
const REFRESH_BEFORE_MS = 5 * 60_000; // renew early so a token never expires while a request that holds it is still running

/** Fetches storage tokens from the Azure Container Apps managed-identity endpoint. Shaped like the SDK's TokenCredential, without adding a package for it. */
export class ManagedIdentityCredential {
  private cached: { token: string; expiresOnTimestamp: number } | null = null;
  private readonly env: Env;
  private readonly http: Fetch;

  constructor(env: Env = process.env, http: Fetch = fetch) {
    this.env = env;
    this.http = http;
  }

  async getToken(): Promise<{ token: string; expiresOnTimestamp: number }> {
    if (this.cached && this.cached.expiresOnTimestamp - REFRESH_BEFORE_MS > Date.now()) return this.cached;
    this.cached = await this.fetchToken();
    return this.cached;
  }

  private async fetchToken(): Promise<{ token: string; expiresOnTimestamp: number }> {
    const endpoint = this.env.IDENTITY_ENDPOINT;
    const header = this.env.IDENTITY_HEADER;
    if (!endpoint || !header) throw new Error('Managed identity is not available: IDENTITY_ENDPOINT or IDENTITY_HEADER is not set.');
    const url = new URL(endpoint);
    url.searchParams.set('api-version', '2019-08-01');
    url.searchParams.set('resource', RESOURCE);
    if (this.env.AZURE_CLIENT_ID) url.searchParams.set('client_id', this.env.AZURE_CLIENT_ID);
    const res = await this.http(url, { headers: { 'X-IDENTITY-HEADER': header }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`Managed identity token request failed with status ${res.status}.`);
    let body: { access_token?: unknown; expires_on?: unknown };
    try { body = await res.json() as typeof body; } catch { throw new Error('Managed identity answered with something that is not JSON.'); }
    const expiresOn = Number(body.expires_on);
    if (typeof body.access_token !== 'string' || !body.access_token || !Number.isFinite(expiresOn)) throw new Error('Managed identity answer has no usable token.');
    return { token: body.access_token, expiresOnTimestamp: expiresOn * 1000 };
  }
}
