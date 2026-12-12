import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { byText, cleanup, click, mount, q, settle } from '../../test/render';
import { setActiveOrg } from '../../utils/hostedOrg';
import type { CallScope } from '../../utils/callScopes';
import { HostedCallsModal } from './HostedCallsModal';

const api = vi.hoisted(() => ({ listStandups: vi.fn(), standupAudience: vi.fn() }));
vi.mock('../../services/standupsApi', async importOriginal => ({ ...(await importOriginal<typeof import('../../services/standupsApi')>()), ...api }));
const notes = vi.hoisted(() => ({ props: vi.fn() }));
vi.mock('../standups/StandupNotes', () => ({
  StandupNotes: (p: { expected?: unknown }) => { notes.props(p); return <p id="notes">notes</p>; },
}));

const ok = <T,>(data: T) => ({ ok: true as const, data });
const audience = { people: [{ id: 'u1', name: 'Asha', email: 'a@x.co' }], teams: [], canMakeMeetLink: true };
const project: CallScope = { type: 'project', id: 'project:a', name: 'Alpha' };
const whole: CallScope = { type: 'org', id: '', name: 'Whole organisation' };

const open = async (scope: CallScope) => {
  mount(<MemoryRouter><HostedCallsModal scope={scope} canManage onClose={() => undefined} /></MemoryRouter>);
  await settle(40);
  await click(byText('button', 'Notes'));
  await settle(40);
};

beforeEach(() => {
  notes.props.mockClear();
  setActiveOrg('org-1');
  api.listStandups.mockResolvedValue(ok([]));
  api.standupAudience.mockResolvedValue(ok(audience));
});
afterEach(() => { cleanup(); setActiveOrg(null); });

describe('the Notes tab of the calls popup', () => {
  it('gives no list of expected people for a project, so "Not written yet" does not name the whole organisation', async () => {
    await open(project);
    expect(q('#notes')).not.toBeNull();
    expect(notes.props.mock.calls.every(([p]) => p.expected === undefined)).toBe(true);
  });

  it('gives the organisation scope the people who could write', async () => {
    await open(whole);
    expect(notes.props).toHaveBeenLastCalledWith({ scope: whole, expected: audience.people });
  });

  it('says there is no organisation instead of loading forever when none is active (error)', async () => {
    setActiveOrg(null);
    await open(project);
    expect(q('#notes')).toBeNull();
    expect(q('[role="alert"]')?.textContent).toContain('not signed in to an organisation');
  });
});
