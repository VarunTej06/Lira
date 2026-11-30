import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { byText, choose, cleanup, click, mount, q, qa } from '../../test/render';
import { addPerson, createTeam, linkPerson, linkTeam, loadPeople, peopleOfScope, setTeamMembers } from '../../utils/peopleStore';
import { must } from '../../utils/must';
import { ScopePeoplePanel } from './ScopePeoplePanel';

const text = () => document.body.textContent ?? '';
const show = (kind: 'space' | 'project' = 'space') => mount(<ScopePeoplePanel owner="space:1" title="People in Lira" kind={kind} />);
const sectionOf = (label: string) => must(q(`section[aria-label="${label}"]`));
const teamId = () => must(loadPeople().teams[0]).id;
const seed = () => { addPerson('Ana', 'a@x.co'); addPerson('Bob', 'b@x.co'); createTeam('Core'); setTeamMembers(teamId(), ['bob']); };

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('the People tab of a space or project', () => {
  it('shows the title and the help line for the space or the project', () => {
    show();
    expect(text()).toContain('People in Lira');
    expect(text()).toContain('offered when assigning tickets of this space. Manage people and teams in Settings, People and teams.');
    cleanup();
    show('project');
    expect(text()).toContain('assigning tickets of this project.');
  });

  it('edge case: says so when no person or team exists at all', () => {
    show();
    expect(text()).toContain('No people or teams yet. Add them in Settings, People and teams.');
    expect(text()).toContain('Everyone who can be assigned here: 0 people');
    expect(q('select')).toBeNull();
  });

  it('edge case: says what is not linked yet', () => {
    seed();
    show();
    expect(text()).toContain('No team linked yet.');
    expect(text()).toContain('No one linked yet.');
  });

  it('links a team from the choice, then lists it with its member count and offers only the rest', async () => {
    seed();
    show();
    await choose(q<HTMLSelectElement>('#scope-team-choice'), teamId());
    await click(byText('button', 'Add', sectionOf('Teams working here')));
    expect(sectionOf('Teams working here').textContent).toContain('Core');
    expect(sectionOf('Teams working here').textContent).toContain('1 member');
    expect(q('#scope-team-choice')).toBeNull();
    expect(peopleOfScope('space:1').teams).toHaveLength(1);
    expect(text()).toContain('Everyone who can be assigned here: 1 person');
  });

  it('links a person, lists the names of everyone assignable, and removes with a labelled button', async () => {
    seed();
    linkTeam('space:1', teamId());
    show();
    await choose(q<HTMLSelectElement>('#scope-person-choice'), 'ana');
    await click(byText('button', 'Add', sectionOf('People')));
    expect(qa('li', sectionOf('Everyone who can be assigned here')).map(li => li.textContent)).toEqual(['Ana', 'Bob']);
    await click(q('[aria-label="Remove Ana"]'));
    expect(text()).toContain('No one linked yet.');
    expect(q('[aria-label="Remove Core"]')?.getAttribute('title')).toBe('Remove Core');
    await click(q('[aria-label="Remove Core"]'));
    expect(text()).toContain('No team linked yet.');
    expect(text()).toContain('Everyone who can be assigned here: 0 people');
  });

  it('keeps Add off until something is chosen', () => {
    seed();
    show();
    expect(must(byText<HTMLButtonElement>('button', 'Add', sectionOf('People'))).disabled).toBe(true);
  });

  it('error: shows a refused change with role alert', async () => {
    seed();
    linkPerson('space:1', 'ana');
    show();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    await click(q('[aria-label="Remove Ana"]'));
    expect(q('[role="alert"]')?.textContent).toBe('Could not save. The browser storage is full or blocked.');
    expect(text()).toContain('a@x.co');
  });
});
