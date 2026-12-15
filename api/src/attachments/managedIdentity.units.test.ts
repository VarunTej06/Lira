import { describe, expect, it, vi } from 'vitest';
import { ManagedIdentityCredential } from './managedIdentity';

const ENV = { IDENTITY_ENDPOINT: 'http://localhost:42356/msi/token', IDENTITY_HEADER: 'header-value-for-tests', AZURE_CLIENT_ID: '11111111-2222-3333-4444-555555555555' };
const answer = (expiresOn: number, token = 'token-for-tests') => new Response(JSON.stringify({ access_token: token, expires_on: String(expiresOn) }), { status: 200 });
const secondsFromNow = (s: number) => Math.floor(Date.now() / 1000) + s;

describe('ManagedIdentityCredential', () => {
  it('asks the identity endpoint for a storage token with the header and the client id', async () => {
    const http = vi.fn(async () => answer(secondsFromNow(3600)));
    const got = await new ManagedIdentityCredential(ENV, http as unknown as typeof fetch).getToken();
    const [url, init] = http.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.origin + url.pathname).toBe('http://localhost:42356/msi/token');
    expect(url.searchParams.get('api-version')).toBe('2019-08-01');
    expect(url.searchParams.get('resource')).toBe('https://storage.azure.com/');
    expect(url.searchParams.get('client_id')).toBe(ENV.AZURE_CLIENT_ID);
    expect((init.headers as Record<string, string>)['X-IDENTITY-HEADER']).toBe(ENV.IDENTITY_HEADER);
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(got.token).toBe('token-for-tests');
  });

  it('leaves client_id out when none is set', async () => {
    const http = vi.fn(async () => answer(secondsFromNow(3600)));
    await new ManagedIdentityCredential({ IDENTITY_ENDPOINT: ENV.IDENTITY_ENDPOINT, IDENTITY_HEADER: ENV.IDENTITY_HEADER }, http as unknown as typeof fetch).getToken();
    expect((http.mock.calls[0] as unknown as [URL])[0].searchParams.has('client_id')).toBe(false);
  });

  it('keeps the token until about five minutes before it ends, then fetches a new one', async () => {
    const http = vi.fn(async () => answer(secondsFromNow(3600)));
    const credential = new ManagedIdentityCredential(ENV, http as unknown as typeof fetch);
    await credential.getToken(); await credential.getToken();
    expect(http).toHaveBeenCalledTimes(1);
    const nearEnd = vi.fn(async () => answer(secondsFromNow(240)));
    const short = new ManagedIdentityCredential(ENV, nearEnd as unknown as typeof fetch);
    await short.getToken(); await short.getToken();
    expect(nearEnd).toHaveBeenCalledTimes(2);
  });

  it('error: says so plainly when the identity endpoint is not set', async () => {
    const http = vi.fn();
    await expect(new ManagedIdentityCredential({}, http as unknown as typeof fetch).getToken()).rejects.toThrow(/IDENTITY_ENDPOINT/);
    expect(http).not.toHaveBeenCalled();
  });

  it('error: a non-200 answer, bad JSON, a missing token and a timeout all fail without the header or token in the message', async () => {
    const cases: (() => Promise<Response>)[] = [
      async () => new Response('denied token-for-tests', { status: 401 }),
      async () => new Response('not json header-value-for-tests', { status: 200 }),
      async () => new Response(JSON.stringify({ expires_on: '1' }), { status: 200 }),
      async () => { throw new DOMException('The operation timed out', 'TimeoutError'); },
    ];
    for (const make of cases) {
      const failure = await new ManagedIdentityCredential(ENV, make as unknown as typeof fetch).getToken().catch((e: unknown) => e);
      expect(failure).toBeInstanceOf(Error);
      expect(String((failure as Error).message)).not.toMatch(/header-value-for-tests|token-for-tests/);
    }
  });
});
