import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addPerson, createTeam, linkPerson, linkTeam, loadPeople, onPeopleChanged, peopleOfScope, personKeyFor, removePerson, removeTeam, renameTeam, setTeamMembers, teamCountOf, unlinkPerson, unlinkTeam, updatePerson,
} from './peopleStore';
import { must } from './must';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const saved = (key: string): unknown => JSON.parse(must(localStorage.getItem(key)));
const teamId = () => must(loadPeople().teams[0]).id;

describe('the key of a person', () => {
  it('is a slug of the name, numbered when taken', () => {
    expect(personKeyFor('Ana Rao', new Set())).toBe('ana-rao');
    expect(personKeyFor('Ana Rao', new Set(['ana-rao']))).toBe('ana-rao-2');
    expect(personKeyFor('Ana Rao', new Set(['ana-rao', 'ana-rao-2']))).toBe('ana-rao-3');
  });
  it('edge case: a name with no letters or digits still gets a key', () => {
    expect(personKeyFor('!!!', new Set())).toBe('person');
    expect(personKeyFor('Ünal Çelik', new Set())).toBe('unal-celik');
  });
});

describe('people', () => {
  it('adds a person, cleans the fields, and keeps the key when the name changes', () => {
    expect(addPerson(' Ana Rao ', 'ANA@x.co')).toEqual({ ok: true });
    expect(loadPeople().directory).toEqual({ 'ana-rao': { key: 'ana-rao', name: 'Ana Rao', email: 'ana@x.co' } });
    expect(updatePerson('ana-rao', 'Anna Rao', 'anna@x.co')).toEqual({ ok: true });
    expect(loadPeople().directory['ana-rao']).toEqual({ key: 'ana-rao', name: 'Anna Rao', email: 'anna@x.co' });
  });
  it('two people with the same name get different keys', () => {
    addPerson('Ana', 'a@x.co');
    addPerson('Ana', 'b@x.co');
    expect(Object.keys(loadPeople().directory)).toEqual(['ana', 'ana-2']);
  });
  it('error: refuses an empty name, a bad email, a missing email and an unknown person, and saves nothing', () => {
    expect(addPerson('', 'a@x.co')).toEqual({ ok: false, error: 'Name: Enter a name' });
    expect(addPerson('Ana', 'nope')).toEqual({ ok: false, error: 'Email: Enter a valid email address' });
    expect(addPerson('Ana', '')).toEqual({ ok: false, error: 'Email: Enter a valid email address' });
    expect(updatePerson('ghost', 'Ana', 'a@x.co')).toEqual({ ok: false, error: 'That person no longer exists.' });
    expect(localStorage.getItem('lira_team_directory')).toBeNull();
  });
  it('removing a person takes them out of every team and every list of people', () => {
    addPerson('Ana', 'a@x.co');
    addPerson('Bob', 'b@x.co');
    createTeam('QA');
    setTeamMembers(teamId(), ['ana', 'bob']);
    localStorage.setItem('lira_scope_team:space:1', JSON.stringify(['ana', 'bob']));
    localStorage.setItem('lira_scope_team:project:p', JSON.stringify(['bob']));
    expect(removePerson('ana')).toEqual({ ok: true });
    expect(Object.keys(loadPeople().directory)).toEqual(['bob']);
    expect(must(loadPeople().teams[0]).memberKeys).toEqual(['bob']);
    expect(saved('lira_scope_team:space:1')).toEqual(['bob']);
    expect(saved('lira_scope_team:project:p')).toEqual(['bob']);
  });
  it('edge case: removing someone who is not there changes nothing', () => {
    expect(removePerson('ghost')).toEqual({ ok: true });
    expect(localStorage.getItem('lira_team_directory')).toBeNull();
  });
  it('error: when the browser refuses to save, it says so and nothing changes', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    expect(addPerson('Ana', 'a@x.co')).toEqual({ ok: false, error: 'Could not save. The browser storage is full or blocked.' });
    expect(loadPeople().directory).toEqual({});
  });
});

describe('teams', () => {
  it('creates, renames, sets members and removes', () => {
    addPerson('Ana', 'a@x.co');
    expect(createTeam(' QA ')).toEqual({ ok: true });
    expect(must(loadPeople().teams[0]).name).toBe('QA');
    expect(renameTeam(teamId(), 'Quality')).toEqual({ ok: true });
    expect(setTeamMembers(teamId(), ['ana', 'ana'])).toEqual({ ok: true });
    expect(loadPeople().teams[0]).toMatchObject({ name: 'Quality', memberKeys: ['ana'] });
    expect(teamCountOf(loadPeople().teams, 'ana')).toBe(1);
    expect(teamCountOf(loadPeople().teams, 'bob')).toBe(0);
    expect(removeTeam(teamId())).toEqual({ ok: true });
    expect(loadPeople().teams).toEqual([]);
  });
  it('removing a team takes it out of every list of teams', () => {
    createTeam('QA');
    const id = teamId();
    localStorage.setItem('lira_scope_teams:space:1', JSON.stringify([id, 'other']));
    removeTeam(id);
    expect(saved('lira_scope_teams:space:1')).toEqual(['other']);
  });
  it('error: refuses an empty name, an unknown team and the 201st team', () => {
    expect(createTeam('  ')).toEqual({ ok: false, error: 'Name: Enter a name' });
    expect(renameTeam('ghost', 'X')).toEqual({ ok: false, error: 'That team no longer exists.' });
    expect(setTeamMembers('ghost', [])).toEqual({ ok: false, error: 'That team no longer exists.' });
    localStorage.setItem('lira_teams', JSON.stringify(Array.from({ length: 200 }, (_, i) => ({ id: `t${i}`, name: 'T', memberKeys: [] }))));
    expect(createTeam('One more')).toEqual({ ok: false, error: 'Keep to 200 teams or fewer.' });
    expect(renameTeam('t1', '')).toEqual({ ok: false, error: 'Name: Enter a name' });
  });
  it('edge case: a stale tick cannot put someone who is not in the directory into a team', () => {
    addPerson('Ana', 'a@x.co');
    createTeam('QA');
    setTeamMembers(teamId(), ['ana', 'stranger']);
    expect(must(loadPeople().teams[0]).memberKeys).toEqual(['ana']);
  });
  it('edge case: removing a team that is not there changes nothing', () => {
    expect(removeTeam('ghost')).toEqual({ ok: true });
    expect(localStorage.getItem('lira_teams')).toBeNull();
  });
});

describe('loading', () => {
  it('error: damaged or hostile storage reads as empty and keeps only what is valid', () => {
    localStorage.setItem('lira_team_directory', '{not json');
    localStorage.setItem('lira_teams', JSON.stringify([{ id: 't', name: 'Ok', memberKeys: [] }, { id: 'bad', name: '', memberKeys: [] }, 'x']));
    expect(loadPeople()).toEqual({ directory: {}, teams: [{ id: 't', name: 'Ok', memberKeys: [] }] });
  });
  it('tells a listener about every change, and stops when told to', () => {
    const seen = vi.fn();
    const stop = onPeopleChanged(seen);
    addPerson('Ana', 'a@x.co');
    expect(seen).toHaveBeenCalledTimes(1);
    stop();
    addPerson('Bob', 'b@x.co');
    expect(seen).toHaveBeenCalledTimes(1);
  });
});

describe('people and teams linked to a space or project', () => {
  const OWNER = 'space:1';
  const setup = () => {
    addPerson('Bob', 'b@x.co'); addPerson('Ana', 'a@x.co'); addPerson('Cy', 'c@x.co');
    createTeam('Core');
    setTeamMembers(teamId(), ['bob', 'cy']);
  };

  it('links a person and a team, and lists everyone assignable once, sorted by name', () => {
    setup();
    expect(linkPerson(OWNER, 'bob')).toEqual({ ok: true });
    expect(linkPerson(OWNER, 'ana')).toEqual({ ok: true });
    expect(linkTeam(OWNER, teamId())).toEqual({ ok: true });
    const s = peopleOfScope(OWNER);
    expect(s.people.map(p => p.name)).toEqual(['Ana', 'Bob']);
    expect(s.teams.map(t => t.name)).toEqual(['Core']);
    expect(s.assignable.map(p => p.name)).toEqual(['Ana', 'Bob', 'Cy']);
  });

  it('uses the list the stand-ups use for people, and its own list for teams', () => {
    setup();
    linkPerson(OWNER, 'ana'); linkTeam(OWNER, teamId());
    expect(saved('lira_scope_team:space:1')).toEqual(['ana']);
    expect(saved('lira_scope_teams:space:1')).toEqual([teamId()]);
  });

  it('reads the people a stand-up already added to the space', () => {
    setup();
    localStorage.setItem('lira_scope_team:space:1', JSON.stringify(['cy']));
    expect(peopleOfScope(OWNER).people.map(p => p.name)).toEqual(['Cy']);
  });

  it('unlinks, and keeps every other link', () => {
    setup();
    linkPerson(OWNER, 'ana'); linkPerson(OWNER, 'bob');
    expect(unlinkPerson(OWNER, 'ana')).toEqual({ ok: true });
    expect(peopleOfScope(OWNER).people.map(p => p.name)).toEqual(['Bob']);
    linkTeam(OWNER, teamId());
    expect(unlinkTeam(OWNER, teamId())).toEqual({ ok: true });
    expect(peopleOfScope(OWNER).teams).toEqual([]);
  });

  it('notifies subscribers when a link changes', () => {
    setup();
    const heard = vi.fn();
    const stop = onPeopleChanged(heard);
    linkPerson(OWNER, 'ana');
    stop();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('edge case: an empty scope has nobody and no teams', () => {
    setup();
    expect(peopleOfScope('project:none')).toEqual({ people: [], teams: [], assignable: [] });
  });

  it('edge case: linking twice keeps one link, and unlinking what is not linked changes nothing', () => {
    setup();
    linkPerson(OWNER, 'ana'); linkPerson(OWNER, 'ana');
    expect(saved('lira_scope_team:space:1')).toEqual(['ana']);
    expect(unlinkPerson(OWNER, 'bob')).toEqual({ ok: true });
    expect(unlinkTeam(OWNER, 'nope')).toEqual({ ok: true });
  });

  it('edge case: a removed team and a removed person drop out of the scope', () => {
    setup();
    linkPerson(OWNER, 'ana'); linkTeam(OWNER, teamId());
    removePerson('ana'); removeTeam(teamId());
    expect(peopleOfScope(OWNER)).toEqual({ people: [], teams: [], assignable: [] });
    expect(localStorage.getItem('lira_scope_teams:space:1')).toBe('[]');
  });

  it('edge case: ids in the stored list that no longer exist are ignored', () => {
    setup();
    localStorage.setItem('lira_scope_team:space:1', JSON.stringify(['ghost', 'ana']));
    localStorage.setItem('lira_scope_teams:space:1', JSON.stringify(['gone']));
    expect(peopleOfScope(OWNER).people.map(p => p.name)).toEqual(['Ana']);
    expect(peopleOfScope(OWNER).teams).toEqual([]);
  });

  it('error: refuses an unknown person, an unknown team and an unusable owner', () => {
    setup();
    expect(linkPerson(OWNER, 'ghost')).toEqual({ ok: false, error: 'That person no longer exists.' });
    expect(linkTeam(OWNER, 'ghost')).toEqual({ ok: false, error: 'That team no longer exists.' });
    expect(linkPerson('', 'ana').ok).toBe(false);
    expect(linkPerson('__proto__', 'ana').ok).toBe(false);
    expect(localStorage.getItem('lira_scope_team:space:1')).toBeNull();
  });

  it('error: says so when the storage is full, and links nothing', () => {
    setup();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    expect(linkPerson(OWNER, 'ana')).toEqual({ ok: false, error: 'Could not save. The browser storage is full or blocked.' });
    expect(peopleOfScope(OWNER).people).toEqual([]);
  });
});
