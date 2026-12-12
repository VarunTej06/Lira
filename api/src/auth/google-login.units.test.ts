import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../audit/audit.service';
import type { Config } from '../config';
import type { DbService } from '../db/db.service';
import type { Http } from '../google/google.service';
import type { MetricsService } from '../observability/metrics.service';
import type { AuthService } from './auth.service';
import { GoogleLoginService } from './google-login.service';

const config = { allowedOrigins: ['https://app.example'], google: { clientId: 'client', clientSecret: 'fake-secret-for-tests', redirectUri: 'x', tokenKey: Buffer.alloc(32, 7).toString('base64') } } as unknown as Config;

function setup(http: Http) {
  const record = vi.fn(async () => undefined);
  const inc = vi.fn();
  const service = new GoogleLoginService(config, {} as DbService, { record } as unknown as AuditService, { inc } as unknown as MetricsService, {} as AuthService, http);
  const started = service.start('login', 0);
  const state = new URL(started.url).searchParams.get('state') ?? '';
  return { service, record, inc, started, state };
}

describe('Google sign-in failures', () => {
  it('error: a call to Google that throws ends as a recorded refusal, not an exception', async () => {
    const { service, record, started, state } = setup(async () => { throw new Error('network down'); });
    expect(await service.finish('code', state, started.cookie, { ip: '1.2.3.4' }, 1000)).toBeNull();
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ action: 'auth.google', outcome: 'denied', detail: { reason: 'exchange' } }));
  });

  it('error: a call to Google that hangs carries a timeout signal, and its abort ends as a refusal', async () => {
    let signal: AbortSignal | undefined;
    const hang: Http = (_url, init) => new Promise((_resolve, reject) => { signal = init?.signal ?? undefined; signal?.addEventListener('abort', () => reject(new Error('aborted'))); });
    const { service, started, state } = setup(hang);
    const pending = service.finish('code', state, started.cookie, { ip: '1.2.3.4' }, 1000);
    await vi.waitFor(() => expect(signal).toBeDefined());
    expect(signal?.aborted).toBe(false);
    signal?.dispatchEvent(new Event('abort'));
    expect(await pending).toBeNull();
  });

  it('error: a missing or altered sign-in cookie is refused before Google is called', async () => {
    const http = vi.fn();
    const { service, record, state } = setup(http as unknown as Http);
    expect(await service.finish('code', state, undefined, { ip: '1.2.3.4' }, 1000)).toBeNull();
    expect(http).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ detail: { reason: 'state' } }));
  });
});
