import { afterEach, describe, expect, it, vi } from 'vitest';
import { startDownload } from './fileDownload';

const api = vi.hoisted(() => ({ downloadAddress: vi.fn() }));
vi.mock('./attachmentsApi', () => api);
afterEach(() => vi.unstubAllGlobals());

describe('starting a download', () => {
  it('goes to the short-lived address and reports nothing wrong', async () => {
    api.downloadAddress.mockResolvedValue({ ok: true, data: { url: 'https://store.example/f?sig=1' } });
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    expect(await startDownload('o', 'f1')).toBe('');
    expect(api.downloadAddress).toHaveBeenCalledWith('o', 'f1');
    expect(assign).toHaveBeenCalledWith('https://store.example/f?sig=1');
  });

  it('gives back the reason and does not leave the page when no address can be made', async () => {
    api.downloadAddress.mockResolvedValue({ ok: false, status: 404, message: 'That file is no longer there.' });
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    expect(await startDownload('o', 'f1')).toBe('That file is no longer there.');
    expect(assign).not.toHaveBeenCalled();
  });
});
