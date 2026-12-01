import { afterEach, describe, expect, it, vi } from 'vitest';
import { SprintFilter } from './SprintFilter';
import { EMPTY_FILTER } from './sprintFilterDefaults';
import { cleanup, click, mount, q, qa, settle, typeInto } from '../../test/render';
import { makeSpace } from '../../test/factories';

afterEach(cleanup);

const spaces = [makeSpace({ id: 1, name: 'Lira', key: 'LIRA', icon: 'L' }), makeSpace({ id: 2, name: 'Courses', key: 'COUR', icon: 'C' }), makeSpace({ id: 3, name: 'Lifestyle', key: 'LIFE', icon: 'F' })];

const PEOPLE_OPTIONS = [{ value: 'team:t1', label: 'Team: Platform' }, { value: 'person:Asha Rao', label: 'Asha Rao' }, { value: 'none', label: 'Unassigned' }];

describe('Sprint filter (Status and Space dropdowns)', () => {
  it('shows Status and Space side by side as two dropdowns', () => {
    mount(<SprintFilter spaces={spaces} assigneeOptions={PEOPLE_OPTIONS} value={EMPTY_FILTER} onChange={() => {}} />);
    expect(q('[data-testid=filter-status]')).not.toBeNull();
    expect(q('[data-testid=filter-space]')).not.toBeNull();
    expect(q('[data-testid=sprint-filter-clear]')).toBeNull(); // nothing to clear yet
  });

  it('lists the four statuses and Blocked with a checkbox each', async () => {
    mount(<SprintFilter spaces={spaces} assigneeOptions={PEOPLE_OPTIONS} value={EMPTY_FILTER} onChange={() => {}} />);
    await click(q('[data-testid=filter-status]'));
    await settle();
    expect(qa('[aria-label="Status filter"] label').map(l => l.textContent?.trim())).toEqual(['Backlog', 'To Do', 'In Progress', 'Done', 'Blocked']);
  });

  it('adds a status to the filter and keeps the chosen spaces', async () => {
    const onChange = vi.fn();
    mount(<SprintFilter spaces={spaces} assigneeOptions={PEOPLE_OPTIONS} value={{ statuses: [], spaceIds: [2] }} onChange={onChange} />);
    await click(q('[data-testid=filter-status]'));
    await settle();
    await click(qa('[aria-label="Status filter"] input[type=checkbox]')[1]); // To Do
    expect(onChange).toHaveBeenCalledWith({ statuses: ['todo'], spaceIds: [2] });
  });

  it('can search the spaces by typing, and choose several', async () => {
    const onChange = vi.fn();
    mount(<SprintFilter spaces={spaces} assigneeOptions={PEOPLE_OPTIONS} value={EMPTY_FILTER} onChange={onChange} />);
    await click(q('[data-testid=filter-space]'));
    await settle();
    await typeInto(q<HTMLInputElement>('[aria-label="Search or type a space"]'), 'li');
    expect(qa('[aria-label="Space filter"] label').map(l => l.textContent?.trim())).toEqual(['Lira', 'Lifestyle']);
    await click(qa('[aria-label="Space filter"] input[type=checkbox]')[0]);
    expect(onChange).toHaveBeenLastCalledWith({ statuses: [], spaceIds: [1] });
  });

  it('offers "Clear filter" once something is chosen, and clears everything', async () => {
    const onChange = vi.fn();
    mount(<SprintFilter spaces={spaces} assigneeOptions={PEOPLE_OPTIONS} value={{ statuses: ['done'], spaceIds: [1] }} onChange={onChange} />);
    await click(q('[data-testid=sprint-filter-clear]'));
    expect(onChange).toHaveBeenCalledWith(EMPTY_FILTER);
  });

  it('lists teams, people and Unassigned under Assignee, and adds a choice while keeping the rest', async () => {
    const onChange = vi.fn();
    mount(<SprintFilter spaces={spaces} assigneeOptions={PEOPLE_OPTIONS} value={{ statuses: ['done'], spaceIds: [] }} onChange={onChange} />);
    await click(q('[data-testid=filter-assignee]'));
    await settle();
    expect(qa('[aria-label="Assignee filter"] label').map(l => l.textContent?.trim())).toEqual(['Team: Platform', 'Asha Rao', 'Unassigned']);
    await click(qa('[aria-label="Assignee filter"] input[type=checkbox]')[0]);
    expect(onChange).toHaveBeenCalledWith({ statuses: ['done'], spaceIds: [], assignees: ['team:t1'] });
  });

  it('edge case: an Assignee choice alone shows Clear filter, and clearing resets it', async () => {
    const onChange = vi.fn();
    mount(<SprintFilter spaces={spaces} assigneeOptions={PEOPLE_OPTIONS} value={{ statuses: [], spaceIds: [], assignees: ['none'] }} onChange={onChange} />);
    await click(q('[data-testid=sprint-filter-clear]'));
    expect(onChange).toHaveBeenCalledWith(EMPTY_FILTER);
  });
});
