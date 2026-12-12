import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HSTS, securityHeaders } from './securityHeaders';

let server: Server;
let base = '';

beforeAll(async () => {
  const app = express();
  app.set('trust proxy', 1);
  app.use(securityHeaders);
  app.get('/ok', (_req, res) => { res.json({ ok: true }); });
  app.get('/denied', (_req, res) => { res.status(401).json({ error: 'no' }); });
  app.use((_req, res) => { res.status(404).json({ error: 'none' }); }); // Express's own 404 page would replace the CSP; Nest answers in JSON
  server = await new Promise<Server>(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>(resolve => { server.close(() => resolve()); }));

const EXPECTED: Record<string, string> = {
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-site',
};

describe('API security headers', () => {
  it('sends every header with its exact value on a normal answer', async () => {
    const res = await fetch(`${base}/ok`);
    for (const [name, value] of Object.entries(EXPECTED)) expect(res.headers.get(name), name).toBe(value);
  });

  it('sends them on an error answer (401) and on an address nobody serves (404)', async () => {
    for (const [path, status] of [['/denied', 401], ['/missing', 404]] as const) {
      const res = await fetch(`${base}${path}`);
      expect(res.status).toBe(status);
      for (const [name, value] of Object.entries(EXPECTED)) expect(res.headers.get(name), `${path} ${name}`).toBe(value);
    }
  });

  it('edge case: leaves out HSTS on plain http, and a forged http forwarding header does not add it', async () => {
    expect((await fetch(`${base}/ok`)).headers.get('strict-transport-security')).toBeNull();
    expect((await fetch(`${base}/ok`, { headers: { 'X-Forwarded-Proto': 'http' } })).headers.get('strict-transport-security')).toBeNull();
  });

  it('sends HSTS when the proxy says the request came over https', async () => {
    const res = await fetch(`${base}/ok`, { headers: { 'X-Forwarded-Proto': 'https' } });
    expect(res.headers.get('strict-transport-security')).toBe('max-age=31536000; includeSubDomains');
    expect(HSTS).toBe('max-age=31536000; includeSubDomains');
  });
});
