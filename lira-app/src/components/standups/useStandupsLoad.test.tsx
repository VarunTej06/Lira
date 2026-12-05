import { act, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIVE_EVENT } from '../../services/hostedLive';
import { cleanup, mount, settle } from '../../test/render';
import { useStandupsLoad, type StandupsLoad } from './useStandupsLoad';

const access = vi.hoisted(() => ({ myAccess: vi.fn() }));
vi.mock('../../services/accessApi', () => access);
const calls = vi.hoisted(() => ({ listStandups: vi.fn(), standupAudience: vi.fn(), googleStatus: vi.fn() }));
vi.mock('../../services/standupsApi', () => calls);

const ok = <T,>(data: T) => ({ ok: true as const, data });
const seen: { load?: StandupsLoad } = {};
function Probe() {
  const { load } = useStandupsLoad('org-1', 0);
  useEffect(() => { seen.load = load; });
  return null;
}

beforeEach(() => {
  access.myAccess.mockResolvedValue(ok({ role: 'member', canManageAccess: false }));
  calls.listStandups.mockResolvedValue(ok([]));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('useStandupsLoad', () => {
  it('loads the calls again when the server says they changed', async () => {
    mount(<Probe />);
    await settle();
    expect(calls.listStandups).toHaveBeenCalledTimes(1);
    act(() => { window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: 'standup' })); });
    await settle();
    expect(calls.listStandups).toHaveBeenCalledTimes(2);
    expect(calls.standupAudience).not.toHaveBeenCalled(); // a member is not shown who could be invited
  });

  it('shows the error when loading again fails, and ignores news about other things', async () => {
    mount(<Probe />);
    await settle();
    act(() => { window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: 'invitation' })); });
    await settle();
    expect(calls.listStandups).toHaveBeenCalledTimes(1);
    calls.listStandups.mockResolvedValue({ ok: false, status: 0, message: 'Could not reach the server.' });
    act(() => { window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: 'standup' })); });
    await settle();
    expect(seen.load).toEqual({ state: 'error', message: 'Could not reach the server.' });
  });
});
