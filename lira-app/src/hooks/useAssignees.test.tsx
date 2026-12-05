import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, mount, q, settle } from '../test/render';
import { setActiveOrg } from '../utils/hostedOrg';
import { LINK_PEOPLE_HINT, assignablePeople, forgetAssignees, useAssigneeHint, useAssignees } from './useAssignees';
import { must } from '../utils/must';
import { act } from 'react';
import { addPerson, createTeam, linkPerson, linkTeam, loadPeople, setTeamMembers, unlinkPerson, unlinkTeam } from '../utils/peopleStore';

const hosted = vi.hoisted(() => ({ on: false }));
vi.mock('../utils/edition', async importOriginal => ({ ...(await importOriginal<typeof import('../utils/edition')>()), isHosted: () => hosted.on }));
const api = vi.hoisted(() => ({ listAssignable: vi.fn() }));
vi.mock('../services/workspaceApi', () => api);

function Probe({ space }: { space: number | undefined }) {
  const options = useAssignees(space);
  return <p id="out">{options.map(o => `${o.value}|${o.label}|${o.initials}`).join(';')}</p>;
}

function Hint({ space }: { space: number }) {
  return <p id="hint">{useAssigneeHint(space)}</p>;
}

beforeEach(() => { hosted.on = false; setActiveOrg(null); forgetAssignees(); api.listAssignable.mockReset(); localStorage.clear(); });
afterEach(cleanup);

const profile = (name: string) => localStorage.setItem('lira_user_profile', JSON.stringify({ name, email: 'm@x.io', initials: 'MR', role: 'Engineer' }));
const values = () => must(must(q('#out')).textContent).split(';').map(o => o.split('|')[0]);

describe('who a ticket can be given to, in the local edition', () => {
  it('lists the people linked to the space, with the person using Lira once, sorted, and asks no server', () => {
    profile('Maya Rao');
    for (const [n, e] of [['Zed Poe', 'z@x.co'], ['Asha Rao', 'a@x.co'], ['Maya Rao', 'm@x.co']]) addPerson(n, e);
    for (const k of ['zed-poe', 'maya-rao']) linkPerson('space:1', k);
    mount(<Probe space={1} />);
    expect(values()).toEqual(['', 'Maya Rao', 'Zed Poe']);
    expect(must(q('#out')).textContent).toContain('Maya Rao|Maya Rao (MR)|MR');
    expect(api.listAssignable).not.toHaveBeenCalled();
  });
  it('offers the members of a linked team', () => {
    profile('');
    addPerson('Asha Rao', 'a@x.co');
    createTeam('Core');
    const team = must(loadPeople().teams[0]);
    setTeamMembers(team.id, ['asha-rao']);
    linkTeam('space:1', team.id);
    mount(<Probe space={1} />);
    expect(values()).toEqual(['', 'Asha Rao']);
  });
  it('edge case: offers only Unassigned and the user when nothing is linked to the space, never the whole directory', () => {
    profile('Maya Rao');
    addPerson('Asha Rao', 'a@x.co');
    addPerson('Ben Lee', 'b@x.co');
    linkPerson('space:2', 'ben-lee');
    mount(<Probe space={1} />);
    expect(values()).toEqual(['', 'Maya Rao']);
  });
  it('edge case: a person linked to space A is not offered in space B', () => {
    profile('');
    addPerson('Asha Rao', 'a@x.co');
    addPerson('Ben Lee', 'b@x.co');
    linkPerson('space:1', 'asha-rao');
    linkPerson('space:2', 'ben-lee');
    mount(<><Probe space={1} /><div id="b"><Probe space={2} /></div></>);
    expect(values()).toEqual(['', 'Asha Rao']);
    expect(must(q('#b')).textContent).toBe('|Unassigned|;Ben Lee|Ben Lee (BL)|BL');
  });
  it('edge case: a team linked to space A is not offered in space B', () => {
    profile('');
    addPerson('Asha Rao', 'a@x.co');
    createTeam('Core');
    const team = must(loadPeople().teams[0]);
    setTeamMembers(team.id, ['asha-rao']);
    linkTeam('space:1', team.id);
    mount(<Probe space={2} />);
    expect(values()).toEqual(['']);
  });
  it('edge case: unlinking a person or a team removes them from the list', async () => {
    profile('');
    addPerson('Asha Rao', 'a@x.co');
    addPerson('Ben Lee', 'b@x.co');
    createTeam('Core');
    const team = must(loadPeople().teams[0]);
    setTeamMembers(team.id, ['ben-lee']);
    linkPerson('space:1', 'asha-rao');
    linkTeam('space:1', team.id);
    mount(<Probe space={1} />);
    expect(values()).toEqual(['', 'Asha Rao', 'Ben Lee']);
    await act(async () => { unlinkPerson('space:1', 'asha-rao'); unlinkTeam('space:1', team.id); });
    expect(values()).toEqual(['']);
  });
  it('edge case: the hint to link people shows only while nothing is linked', async () => {
    addPerson('Asha Rao', 'a@x.co');
    mount(<Hint space={1} />);
    expect(must(q('#hint')).textContent).toBe(LINK_PEOPLE_HINT);
    await act(async () => { linkPerson('space:1', 'asha-rao'); });
    expect(must(q('#hint')).textContent).toBe('');
  });
  it('edge case: offers only Unassigned and the user when there are no people at all', () => {
    profile('Maya Rao');
    mount(<Probe space={undefined} />);
    expect(values()).toEqual(['', 'Maya Rao']);
  });
  it('updates when a person is linked, without reloading', async () => {
    profile('');
    addPerson('Asha Rao', 'a@x.co');
    addPerson('Ben Lee', 'b@x.co');
    linkPerson('space:1', 'asha-rao');
    mount(<Probe space={1} />);
    expect(values()).toEqual(['', 'Asha Rao']);
    await act(async () => { linkPerson('space:1', 'ben-lee'); });
    expect(values()).toEqual(['', 'Asha Rao', 'Ben Lee']);
  });
});

describe('who a ticket can be given to, in the hosted edition', () => {
  beforeEach(() => { hosted.on = true; setActiveOrg('org-1', 'member'); });

  it('lists the people of the space from the server, with initials from their names, after Unassigned', async () => {
    addPerson('Ben Lee', 'b@x.co');
    api.listAssignable.mockResolvedValue({ ok: true, data: [{ userId: 'u1', name: 'Asha Rao' }, { userId: 'u2', name: 'Ben' }] });
    mount(<Probe space={4} />);
    await settle(20);
    expect(api.listAssignable).toHaveBeenCalledWith('org-1', 4);
    expect(must(q('#out')).textContent).toBe('|Unassigned|;Asha Rao|Asha Rao (AR)|AR;Ben|Ben (B)|B');
    expect(must(q('#out')).textContent).not.toContain('Ben Lee'); // the local directory is not offered to real people
  });
  it('asks once for a space however many tickets on the screen ask, and again for another space', async () => {
    api.listAssignable.mockResolvedValue({ ok: true, data: [] });
    mount(<><Probe space={4} /><Probe space={4} /><Probe space={5} /></>);
    await settle(20);
    expect(api.listAssignable.mock.calls.map(c => c[1]).sort()).toEqual([4, 5]);
  });
  it('offers only Unassigned when the server cannot be reached, so that nothing wrong is offered', async () => {
    api.listAssignable.mockResolvedValue({ ok: false, status: 0, message: 'offline' });
    mount(<Probe space={4} />);
    await settle(20);
    expect(must(q('#out')).textContent).toBe('|Unassigned|');
  });
  it('gives the ids with the names for turning a name into the id the server stores', async () => {
    api.listAssignable.mockResolvedValue({ ok: true, data: [{ userId: 'u1', name: 'Asha Rao' }] });
    expect(await assignablePeople('org-1', 4)).toEqual([{ userId: 'u1', name: 'Asha Rao' }]);
  });
  it('edge case: a failed answer is an error for the id lookup and is not remembered, so the next ask tries again', async () => {
    api.listAssignable.mockResolvedValueOnce({ ok: false, status: 0, message: 'offline' }).mockResolvedValue({ ok: true, data: [{ userId: 'u1', name: 'Asha Rao' }] });
    await expect(assignablePeople('org-1', 4)).rejects.toThrow('offline');
    expect(await assignablePeople('org-1', 4)).toHaveLength(1);
  });
  it('asks nothing before there is a space', async () => {
    mount(<Probe space={undefined} />);
    await settle(20);
    expect(api.listAssignable).not.toHaveBeenCalled();
  });
});
