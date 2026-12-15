import { BlobServiceClient, type UserDelegationKey } from '@azure/storage-blob';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AzureBlobStore } from './blob-store';
import { ManagedIdentityCredential } from './managedIdentity';

const NOW = new Date('2026-11-20T10:00:00.000Z');
const VALUE = Buffer.from('delegation-key-for-tests-0123456789').toString('base64');
const keyFor = (from: Date): UserDelegationKey => ({
  signedObjectId: '11111111-2222-3333-4444-555555555555', signedTenantId: '66666666-7777-8888-9999-000000000000',
  signedStartsOn: from, signedExpiresOn: new Date(from.getTime() + 3600_000), signedService: 'b', signedVersion: '2024-11-04', value: VALUE,
});
const identity = new ManagedIdentityCredential({}, vi.fn() as unknown as typeof fetch);

afterEach(() => { vi.restoreAllMocks(); });

describe('AzureBlobStore with a managed identity', () => {
  it('signs a link with the user delegation fields and no account key', async () => {
    vi.spyOn(BlobServiceClient.prototype, 'getUserDelegationKey').mockResolvedValue(keyFor(NOW) as never);
    const store = new AzureBlobStore('liraspaces12345', undefined, 'attachments', () => NOW, identity);
    const u = new URL((await store.uploadUrl('org/1/abc', 600)).url);
    expect(u.searchParams.get('skoid')).toBe('11111111-2222-3333-4444-555555555555');
    expect(u.searchParams.get('sktid')).toBe('66666666-7777-8888-9999-000000000000');
    expect(u.searchParams.get('sv')).toBeTruthy();
    expect(u.searchParams.get('sp')).toBe('cw');
    expect(u.searchParams.get('se')).toBe('2026-11-20T10:10:00Z');
    expect(u.searchParams.get('sr')).toBe('b');
    expect(u.searchParams.get('sig')).toBeTruthy();
    expect(u.toString()).not.toContain(VALUE);
  });

  it('asks for the key once while it lives, and again when under ten minutes are left', async () => {
    let now = NOW;
    const ask = vi.spyOn(BlobServiceClient.prototype, 'getUserDelegationKey').mockImplementation(async () => keyFor(now) as never);
    const store = new AzureBlobStore('liraspaces12345', undefined, 'attachments', () => now, identity);
    await store.uploadUrl('a', 60); await store.downloadUrl('a', 60, 'a.png', 'image/png');
    expect(ask).toHaveBeenCalledTimes(1);
    now = new Date(NOW.getTime() + 49 * 60_000);
    await store.uploadUrl('a', 60);
    expect(ask).toHaveBeenCalledTimes(1);
    now = new Date(NOW.getTime() + 51 * 60_000);
    await store.uploadUrl('a', 60);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('shares one request between callers that arrive together', async () => {
    const ask = vi.spyOn(BlobServiceClient.prototype, 'getUserDelegationKey').mockImplementation(async () => { await Promise.resolve(); return keyFor(NOW) as never; });
    const store = new AzureBlobStore('liraspaces12345', undefined, 'attachments', () => NOW, identity);
    await Promise.all([1, 2, 3, 4, 5].map(n => store.uploadUrl(`p${n}`, 60)));
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('error: a failed key request is passed on, and the next call tries again', async () => {
    const ask = vi.spyOn(BlobServiceClient.prototype, 'getUserDelegationKey').mockRejectedValueOnce(new Error('no token')).mockImplementation(async () => keyFor(NOW) as never);
    const store = new AzureBlobStore('liraspaces12345', undefined, 'attachments', () => NOW, identity);
    await expect(store.uploadUrl('a', 60)).rejects.toThrow('no token');
    await expect(store.uploadUrl('a', 60)).resolves.toBeTruthy();
    expect(ask).toHaveBeenCalledTimes(2);
  });
});

describe('AzureBlobStore with an account key', () => {
  it('signs with the key and never asks for a delegation key', async () => {
    const ask = vi.spyOn(BlobServiceClient.prototype, 'getUserDelegationKey');
    const store = new AzureBlobStore('liraspaces12345', Buffer.from('a-test-key-that-is-not-real-0123456789').toString('base64'), 'attachments', () => NOW);
    const u = new URL((await store.uploadUrl('a', 60)).url);
    expect(u.searchParams.get('sig')).toBeTruthy();
    expect(u.searchParams.has('skoid')).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });
});
