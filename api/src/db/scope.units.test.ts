import { describe, expect, it } from 'vitest';
import { currentScope, runInScope, scopeForPath, scopeSettings } from './scope';

const ID = '3f2b8c1e-5d4a-4b6f-9e2d-0a1b2c3d4e5f';

describe('the scope of a request', () => {
  it('is the organisation for its routes, with or without more after the id', () => {
    expect(scopeForPath(`/api/orgs/${ID}/spaces`)).toEqual({ org: ID });
    expect(scopeForPath(`/api/orgs/${ID}`)).toEqual({ org: ID });
    expect(scopeForPath(`/api/orgs/${ID.toUpperCase()}/ai/ask?x=1`)).toEqual({ org: ID });
  });
  it('is nothing when the id is not an id, so the database shows nothing', () => {
    expect(scopeForPath('/api/orgs/not-an-id/spaces')).toBeUndefined();
    expect(scopeForPath("/api/orgs/1' OR '1'='1/spaces")).toBeUndefined();
  });
  it('may cross organisations on every other route', () => {
    for (const p of ['/api/auth/login', '/api/me', '/api/invitations/accept', '/api/google/callback', '/health', '/api/organisations']) expect(scopeForPath(p), p).toBe('all');
  });
});

describe('scope settings and carrying the scope', () => {
  it('turns a scope into the two database settings, and no scope into empty ones', () => {
    expect(scopeSettings({ org: ID })).toEqual(['org', ID]);
    expect(scopeSettings('all')).toEqual(['all', '']);
    expect(scopeSettings(undefined)).toEqual(['', '']);
  });
  it('keeps the scope through awaited work, and only inside the run', async () => {
    expect(currentScope()).toBeUndefined();
    const seen = await runInScope({ org: ID }, async () => { await new Promise(r => setTimeout(r, 1)); return currentScope(); });
    expect(seen).toEqual({ org: ID });
    expect(currentScope()).toBeUndefined();
  });
});
