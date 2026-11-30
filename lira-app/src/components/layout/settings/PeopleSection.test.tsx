import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { byText, cleanup, click, mount, q, qa, settle, typeInto } from '../../../test/render';
import { addPerson, createTeam, loadPeople } from '../../../utils/peopleStore';
import { db } from '../../../db/db';
import { makeIssue } from '../../../test/factories';
import { must } from '../../../utils/must';

const confirm = vi.hoisted(() => ({ answer: true }));
vi.mock('../../common/dialogStore', () => ({ confirmDialog: vi.fn(async () => confirm.answer) }));

import { PeopleSection } from './PeopleSection';

const text = () => document.body.textContent ?? '';
const field = (id: string) => q<HTMLInputElement>(`#${id}`);
const alerts = () => qa('[role="alert"]').map(a => a.textContent);

beforeEach(() => { localStorage.clear(); confirm.answer = true; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('the People and teams page', () => {
  it('shows nothing on any other page of the settings', () => {
    mount(<PeopleSection activeSection="profile" />);
    expect(text()).toBe('');
  });

  it('edge case: says what is empty, and the help line', () => {
    mount(<PeopleSection activeSection="people" />);
    expect(text()).toContain('No people yet. Add the first person.');
    expect(text()).toContain('No teams yet.');
    expect(text()).toContain('People here are for assigning and stand-ups. Nobody signs in and no email is sent.');
  });

  it('adds a person through the form and empties the form', async () => {
    mount(<PeopleSection activeSection="people" />);
    await typeInto(field('add-person-name'), 'Ana Rao');
    await typeInto(field('add-person-email'), 'ana@x.co');
    await click(byText('button', 'Add person'));
    expect(text()).toContain('Ana Rao');
    expect(text()).toContain('ana@x.co');
    expect(text()).toContain('0 teams');
    expect(field('add-person-name')?.value).toBe('');
    expect(Object.keys(loadPeople().directory)).toEqual(['ana-rao']);
  });

  it('error: shows the problem next to the form and adds nobody', async () => {
    mount(<PeopleSection activeSection="people" />);
    await typeInto(field('add-person-name'), 'Ana');
    await typeInto(field('add-person-email'), 'nope');
    await click(byText('button', 'Add person'));
    expect(alerts()).toEqual(['Email: Enter a valid email address']);
    expect(loadPeople().directory).toEqual({});
  });

  it('edits a person in the row, and cancel leaves them alone', async () => {
    addPerson('Ana', 'a@x.co');
    mount(<PeopleSection activeSection="people" />);
    await click(q('[aria-label="Edit Ana"]'));
    await click(byText('button', 'Cancel'));
    expect(loadPeople().directory.ana?.name).toBe('Ana');
    await click(q('[aria-label="Edit Ana"]'));
    await typeInto(field('edit-ana-name'), 'Anna');
    await click(byText('button', 'Save'));
    expect(loadPeople().directory.ana?.name).toBe('Anna');
    expect(text()).toContain('Anna');
  });

  it('removes a person only after the confirmation', async () => {
    addPerson('Ana', 'a@x.co');
    mount(<PeopleSection activeSection="people" />);
    confirm.answer = false;
    await click(q('[aria-label="Remove Ana"]'));
    expect(Object.keys(loadPeople().directory)).toEqual(['ana']);
    confirm.answer = true;
    await click(q('[aria-label="Remove Ana"]'));
    expect(loadPeople().directory).toEqual({});
    expect(text()).toContain('No people yet.');
  });

  it('makes a team, picks its members, renames it and removes it', async () => {
    addPerson('Ana', 'a@x.co');
    mount(<PeopleSection activeSection="people" />);
    await typeInto(field('new-team-name'), 'QA');
    await click(byText('button', 'Add team'));
    expect(text()).toContain('0 members');
    await click(byText('button', 'Members'));
    const box = must(q<HTMLInputElement>('fieldset input[type="checkbox"]'));
    await click(box);
    expect(must(loadPeople().teams[0]).memberKeys).toEqual(['ana']);
    expect(text()).toContain('1 member');
    expect(text()).toContain('1 team');
    await click(q('[aria-label="Rename QA"]'));
    await typeInto(q<HTMLInputElement>('[id^="rename-"]'), 'Quality');
    await click(byText('button', 'Save'));
    expect(must(loadPeople().teams[0]).name).toBe('Quality');
    await click(q('[aria-label="Remove Quality"]'));
    expect(loadPeople().teams).toEqual([]);
  });

  it('error: refuses an empty team name with a message beside the field', async () => {
    mount(<PeopleSection activeSection="people" />);
    await click(byText('button', 'Add team'));
    expect(alerts()).toEqual(['Name: Enter a name']);
  });

  it('edge case: the member list says to add people first when there are none, and follows changes made elsewhere', async () => {
    createTeam('QA');
    mount(<PeopleSection activeSection="people" />);
    await click(byText('button', 'Members'));
    expect(text()).toContain('Add people first');
    act(() => { addPerson('Bob', 'b@x.co'); });
    expect(text()).toContain('Bob');
  });

  it('error: shows a removal the browser refused, for a person and for a team', async () => {
    addPerson('Ana', 'a@x.co'); createTeam('QA');
    mount(<PeopleSection activeSection="people" />);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    await click(q('[aria-label="Remove Ana"]'));
    await click(q('[aria-label="Remove QA"]'));
    expect(alerts()).toEqual(['Could not save. The browser storage is full or blocked.', 'Could not save. The browser storage is full or blocked.']);
    expect(Object.keys(loadPeople().directory)).toEqual(['ana']);
  });

  it('error: shows a member change the browser refused, inside the member group', async () => {
    addPerson('Ana', 'a@x.co'); createTeam('QA');
    mount(<PeopleSection activeSection="people" />);
    await click(byText('button', 'Members'));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    await click(q('fieldset input[type="checkbox"]'));
    expect(q('fieldset [role="alert"]')?.textContent).toBe('Could not save. The browser storage is full or blocked.');
  });
});

describe('renaming a person', () => {
  it('carries the new name to their tickets', async () => {
    addPerson('Ana Rao', 'ana@x.co');
    const id = await db.issues.add(makeIssue({ id: undefined, assignee: 'Ana Rao', assigneeInitials: 'AR' }));
    mount(<PeopleSection activeSection="people" />);
    await click(must(q('[aria-label="Edit Ana Rao"]')));
    await typeInto(field('edit-ana-rao-name'), 'Ana Menon');
    await click(byText('button', 'Save'));
    await settle(20);
    expect(await db.issues.get(id)).toMatchObject({ assignee: 'Ana Menon', assigneeInitials: 'AM' });
  });
  it('edge case: leaves tickets alone when only the email changes', async () => {
    addPerson('Ana Rao', 'ana@x.co');
    const id = await db.issues.add(makeIssue({ id: undefined, assignee: 'Ana Rao', assigneeInitials: 'AR' }));
    const before = await db.issues.get(id);
    mount(<PeopleSection activeSection="people" />);
    await click(must(q('[aria-label="Edit Ana Rao"]')));
    await typeInto(field('edit-ana-rao-email'), 'new@x.co');
    await click(byText('button', 'Save'));
    await settle(20);
    expect(await db.issues.get(id)).toEqual(before);
  });
});
