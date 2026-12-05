import { act, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIVE_EVENT } from '../../services/hostedLive';
import { cleanup, mount, settle } from '../../test/render';
import { setActiveOrg } from '../../utils/hostedOrg';
import { useTeamsData, type TeamsData } from './useTeamsData';

const api = vi.hoisted(() => ({ myAccess: vi.fn(), listMembers: vi.fn(), listTeams: vi.fn(), listInvitations: vi.fn() }));
vi.mock('../../services/accessApi', () => api);

const ok = <T,>(data: T) => ({ ok: true as const, data });
const seen: { data?: TeamsData } = {};
function Probe() {
  const [data] = useTeamsData();
  useEffect(() => { seen.data = data; });
  return null;
}

beforeEach(() => {
  setActiveOrg('org-1');
  api.myAccess.mockResolvedValue(ok({ role: 'owner', canManageAccess: true }));
  api.listMembers.mockResolvedValue(ok([]));
  api.listTeams.mockResolvedValue(ok([]));
  api.listInvitations.mockResolvedValue(ok([]));
});
afterEach(() => { cleanup(); setActiveOrg(null); vi.clearAllMocks(); });

describe('useTeamsData', () => {
  it('loads the invitations again when the server says they changed, and not for other news', async () => {
    mount(<Probe />);
    await settle();
    expect(api.listInvitations).toHaveBeenCalledTimes(1);
    api.listInvitations.mockResolvedValue(ok([{ id: 'i1', email: 'a@example.com', role: 'member', teamId: null, spaceId: null, level: null, shares: null, expiresAt: '2026-12-12T00:00:00Z' }]));
    act(() => { window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: 'standup' })); });
    await settle();
    expect(api.listInvitations).toHaveBeenCalledTimes(1);
    act(() => { window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: 'invitation' })); });
    await settle();
    expect(api.listInvitations).toHaveBeenCalledTimes(2);
    expect(seen.data?.state === 'ready' && seen.data.invitations.map(i => i.id)).toEqual(['i1']);
  });

  it('says denied to someone who may not manage access, and asks for no invitations even when told they changed', async () => {
    api.myAccess.mockResolvedValue(ok({ role: 'member', canManageAccess: false }));
    mount(<Probe />);
    act(() => { window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: 'invitation' })); });
    await settle();
    expect(seen.data).toEqual({ state: 'denied' });
    expect(api.listInvitations).not.toHaveBeenCalled();
  });
});
