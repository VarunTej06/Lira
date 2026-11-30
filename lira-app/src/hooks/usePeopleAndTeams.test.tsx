import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { cleanup, mount } from '../test/render';
import { usePeopleAndTeams } from './usePeopleAndTeams';
import { addPerson, createTeam } from '../utils/peopleStore';

function Probe() {
  const { directory, teams } = usePeopleAndTeams();
  return <p data-testid="out">{Object.keys(directory).join(',')}|{teams.map(t => t.name).join(',')}</p>;
}
const out = () => document.querySelector('[data-testid="out"]')?.textContent;

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('usePeopleAndTeams', () => {
  it('reads what is saved and follows every change', () => {
    addPerson('Ana', 'a@x.co');
    mount(<Probe />);
    expect(out()).toBe('ana|');
    act(() => { createTeam('QA'); });
    expect(out()).toBe('ana|QA');
  });
  it('edge case: nothing saved reads as empty, and damaged storage does not crash', () => {
    localStorage.setItem('lira_teams', '{oops');
    mount(<Probe />);
    expect(out()).toBe('|');
  });
});
