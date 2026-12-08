import { act, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIVE_EVENT } from '../services/hostedLive';
import { cleanup, mount, settle } from '../test/render';
import { setActiveOrg } from '../utils/hostedOrg';
import { useBlockedFiles } from './useBlockedFiles';

const api = vi.hoisted(() => ({ listBlocked: vi.fn() }));
vi.mock('../services/attachmentsApi', () => api);
const edition = vi.hoisted(() => ({ hosted: true }));
vi.mock('../utils/edition', async importOriginal => ({ ...(await importOriginal<typeof import('../utils/edition')>()), isHosted: () => edition.hosted }));

const blocked = [{ id: 'f1', ticketId: 4, name: 'setup.zip', scannedAt: '2026-12-08T10:00:00Z', createdBy: 'Sara' }];
const seen: { names?: string[] } = {};
function Probe() {
  const names = useBlockedFiles().map(f => f.name);
  useEffect(() => { seen.names = names; });
  return null;
}

beforeEach(() => { api.listBlocked.mockReset(); api.listBlocked.mockResolvedValue({ ok: true, data: blocked }); edition.hosted = true; seen.names = undefined; });
afterEach(() => { cleanup(); setActiveOrg(null); });

describe('the blocked files for the bell', () => {
  it('lists them for the Owner and reads again when the server says a check ended', async () => {
    setActiveOrg('o', 'owner');
    mount(<Probe />);
    await settle(20);
    expect(seen.names).toEqual(['setup.zip']);
    await act(async () => { window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: 'attachment' })); });
    await settle(20);
    expect(api.listBlocked).toHaveBeenCalledTimes(2);
  });

  it('lists them for an Admin', async () => {
    setActiveOrg('o', 'admin');
    mount(<Probe />);
    await settle(20);
    expect(seen.names).toEqual(['setup.zip']);
  });

  it('makes no call and shows nothing for a member, in the local edition, or when the server refuses', async () => {
    setActiveOrg('o', 'member');
    mount(<Probe />);
    await settle(20);
    cleanup();
    edition.hosted = false;
    setActiveOrg('o', 'owner');
    mount(<Probe />);
    await settle(20);
    expect(api.listBlocked).not.toHaveBeenCalled();
    cleanup();
    edition.hosted = true;
    api.listBlocked.mockResolvedValue({ ok: false, status: 403, message: 'No.' });
    mount(<Probe />);
    await settle(20);
    expect(seen.names).toEqual([]);
  });
});
