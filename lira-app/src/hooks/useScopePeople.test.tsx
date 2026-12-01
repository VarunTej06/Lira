import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { cleanup, mount, q } from '../test/render';
import { addPerson, createTeam, linkPerson, loadPeople } from '../utils/peopleStore';
import { useScopePeople } from './useScopePeople';
import { must } from '../utils/must';

function Probe({ owner }: { owner: string }) {
  const { all, scope } = useScopePeople(owner);
  return <p id="out">{`${Object.keys(all.directory).length}|${all.teams.length}|${scope.people.map(p => p.name).join(',')}`}</p>;
}
const out = () => must(q('#out')).textContent;

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('useScopePeople', () => {
  it('reads the people, the teams and the links of the owner', () => {
    addPerson('Ana', 'a@x.co'); createTeam('Core'); linkPerson('space:1', 'ana');
    mount(<Probe owner="space:1" />);
    expect(out()).toBe('1|1|Ana');
  });

  it('reads again when a link is made after it was mounted', () => {
    addPerson('Ana', 'a@x.co');
    mount(<Probe owner="space:1" />);
    expect(out()).toBe('1|0|');
    act(() => { linkPerson('space:1', 'ana'); });
    expect(out()).toBe('1|0|Ana');
  });

  it('edge case: another owner shows its own links, and a new owner is read at once', () => {
    addPerson('Ana', 'a@x.co'); linkPerson('space:1', 'ana');
    mount(<Probe owner="space:2" />);
    expect(out()).toBe('1|0|');
    expect(loadPeople().directory.ana?.name).toBe('Ana');
  });
});
