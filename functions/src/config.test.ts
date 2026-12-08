import { describe, expect, it } from 'vitest';
import { loadConfig } from './config';

const good = { ATTACHMENTS_ACCOUNT_URL: 'https://acct.blob.core.windows.net/', API_BASE_URL: 'https://api.example.invalid/', SCAN_API_AUDIENCE: 'api://x' };

describe('loadConfig', () => {
  it('reads the three settings', () => {
    expect(loadConfig(good)).toEqual({ accountHost: 'acct.blob.core.windows.net', accountUrl: 'https://acct.blob.core.windows.net', apiBaseUrl: 'https://api.example.invalid', audience: 'api://x' });
  });
  it('rejects a missing setting', () => {
    expect(() => loadConfig({ ...good, SCAN_API_AUDIENCE: undefined })).toThrow(/SCAN_API_AUDIENCE/);
  });
  it('rejects a plain http API address', () => {
    expect(() => loadConfig({ ...good, API_BASE_URL: 'http://api.example.invalid' })).toThrow(/API_BASE_URL/);
  });
  it('rejects empty settings', () => {
    expect(() => loadConfig({})).toThrow(/Invalid function settings/);
  });
});
