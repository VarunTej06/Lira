import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, mount, q } from '../../test/render';
import { makeSpace } from '../../test/factories';
import { createTeam, loadPeople } from '../../utils/peopleStore';
import { addScopeTeam } from '../../utils/standupUtils';
import { must } from '../../utils/must';
import { SprintPageHeader } from './SprintPageHeader';

const SPACES = [makeSpace({ id: 1, name: 'Alpha' })];
const line = () => q('[data-testid="sprint-teams"]')?.textContent;
const show = (scope: 'all' | number) => mount(<SprintPageHeader spaces={SPACES} scope={scope} onScopeChange={() => undefined} sprint="2026-11" />);
const link = (name: string) => {
  createTeam(name);
  addScopeTeam({ type: 'sprint', id: 'sprint:2026-11:1', name: 'S', sprint: '2026-11', spaceId: 1 }, must(loadPeople().teams.find(t => t.name === name)).id);
};

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('SprintPageHeader teams line', () => {
  it('names the teams linked to the sprint under the title', () => {
    link('Core'); link('Ops');
    show(1);
    expect(line()).toBe('Teams: Core, Ops');
  });

  it('edge case: shows no line when no team is linked', () => {
    show(1);
    expect(line()).toBeUndefined();
  });
});
