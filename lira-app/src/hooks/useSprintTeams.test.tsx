import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { cleanup, mount, q } from '../test/render';
import { createTeam, loadPeople } from '../utils/peopleStore';
import { addScopeTeam } from '../utils/standupUtils';
import { useSprintTeams } from './useSprintTeams';
import { must } from '../utils/must';

function Probe({ scope }: { scope: 'all' | number }) {
  return <p id="out">{useSprintTeams('2026-11', scope).map(t => t.name).join(',')}</p>;
}
const out = () => must(q('#out')).textContent;
const scopeOf = (spaceId: number) => ({ type: 'sprint' as const, id: `sprint:2026-11:${spaceId}`, name: 'S', sprint: '2026-11', spaceId });
const teamId = (name: string) => must(loadPeople().teams.find(t => t.name === name)).id;

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('useSprintTeams', () => {
  it('lists the teams linked to the sprint of one space and reads again when a team is linked', () => {
    createTeam('Core');
    mount(<Probe scope={1} />);
    expect(out()).toBe('');
    act(() => { addScopeTeam(scopeOf(1), teamId('Core')); });
    expect(out()).toBe('Core');
  });

  it('edge case: a sprint across all spaces lists the teams of every space, and another space lists only its own', () => {
    createTeam('Core'); createTeam('Ops');
    addScopeTeam(scopeOf(1), teamId('Core'));
    addScopeTeam(scopeOf(2), teamId('Ops'));
    mount(<Probe scope="all" />);
    expect(out().split(',').sort()).toEqual(['Core', 'Ops']);
    cleanup();
    mount(<Probe scope={2} />);
    expect(out()).toBe('Ops');
  });
});
