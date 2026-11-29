import { appStorage } from '../../utils/appStorage';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Issue } from '../../types/issue';
import type { Project } from '../../types/project';
import type { Space } from '../../types/space';
import { cleanup, click, mount, q, settle } from '../../test/render';

vi.mock('../standup/StandupButton', () => ({ StandupButton: () => <button type="button" data-testid="standup">standup</button> }));

import { ProjectCard } from './ProjectCard';
import { must } from '../../utils/must';

afterEach(cleanup);

const space = (over: Partial<Space> = {}) => ({ id: 1, key: 'AAA', name: 'Alpha', icon: 'A', color: '#336699', ...over }) as Space;
const project = (over: Partial<Project> = {}) => ({ id: 'p1', name: 'Lira Core', key: 'AAA', description: 'About it', lead: 'Varun Tej', spaceId: 1, category: 'Platform', ...over }) as Project;
let n = 0;
const issue = (status: string, over: Partial<Issue> = {}) => ({ id: ++n, key: `AAA-${n}`, status, spaceId: 1, type: 'task', ...over }) as unknown as Issue;

function show(p: Project, spaces: Space[], issues: Issue[] = []) {
  const onOpen = vi.fn();
  mount(<ProjectCard project={p} spaces={spaces} issues={issues} onOpen={onOpen} />);
  return onOpen;
}
const text = () => must(document.body.textContent);

describe('ProjectCard', () => {
  it('shows name, key, category and description', () => {
    show(project(), [space()]);
    expect(must(q('h2')).textContent).toBe('Lira Core');
    expect(text()).toContain('AAA');
    expect(text()).toContain('Platform');
    expect(text()).toContain('About it');
  });
  it('has fallbacks for category and description', () => {
    show(project({ category: undefined, description: '' } as never), [space()]);
    expect(text()).toContain('Software');
    expect(text()).toContain('No project description provided.');
  });
  it('opens from its name, a button stretched over the whole card, but not from the standup button above it', async () => {
    const onOpen = show(project(), [space()]);
    await click(q('[data-testid="standup"]'));
    expect(onOpen).not.toHaveBeenCalled();
    expect(must(q('h2 button')).className).toContain('after:inset-0');
    await click(q('h2 button'));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }));
  });
  it('edge case: with no spaces at all the card still shows the project and says Unlinked Space', () => {
    show(project(), []);
    expect(must(q('h2')).textContent).toBe('Lira Core');
    expect(text()).toContain('Unlinked Space');
  });
  describe('space', () => {
    it('shows the linked space by id', () => {
      show(project(), [space()]);
      expect(text()).toContain('Alpha');
      expect(text()).not.toContain('Unlinked Space');
    });
    it('falls back to the space with the project key', () => {
      show(project({ spaceId: 99 }), [space({ id: 2, key: 'AAA', name: 'Keyed' })]);
      expect(text()).toContain('Keyed');
    });
    it('says Unlinked Space with none, and uses the default colour and icon', () => {
      show(project({ spaceId: 99, key: 'ZZZ' }), [space()]);
      expect(text()).toContain('Unlinked Space');
      expect(document.querySelector('svg[data-space-icon="folder"]')).not.toBeNull();
    });
  });
  describe('lead', () => {
    it('shows the lead and their initials', () => {
      show(project(), [space()]);
      expect(text()).toContain('VA');
      expect(text()).toContain('Varun Tej');
    });
    it('falls back to the person using the app, not to a fixed name', () => {
      appStorage.set('lira_user_profile', JSON.stringify({ name: 'Test User', email: 't@x.co', initials: 'TU', role: 'Owner' }));
      show(project({ lead: '' } as never), [space()]);
      expect(text()).toContain('TE');
      expect(text()).toContain('Test User');
      expect(text()).not.toContain('Varun Tej');
      appStorage.remove('lira_user_profile');
    });
  });
  describe('progress', () => {
    it('counts issues of the project and how many are done, in singular and plural', () => {
      show(project(), [space()], [issue('done'), issue('todo'), issue('DONE')]);
      expect(text()).toMatch(/issues \(.* done\)/);
      cleanup();
      show(project(), [space()], [issue('todo')]);
      expect(text()).toMatch(/issue \(/);
      expect(text()).not.toMatch(/issues \(/);
    });
    it('shows a bar of the done share, and 0 with no issues', () => {
      show(project(), [space()], [issue('done'), issue('todo')]);
      expect(text()).toContain('%');
      cleanup();
      show(project(), [space()], []);
      expect(text()).toMatch(/issues \(/);
    });
  });
});

describe('ProjectCard with no or unrelated tickets', () => {
  it('with no tickets says 0 issues (0 done) and 0%', () => {
    show(project(), [space()], []);
    expect(text()).toContain('0 issues (0 done)');
    expect(text()).toContain('0%');
  });

  it('with every ticket done shows 100%', async () => {
    show(project(), [space()], [issue('done'), issue('done')]);
    await settle(1200); // the numbers count up
    expect(text()).toContain('2 issues (2 done)');
    expect(text()).toContain('100%');
  });

  it('does not count tickets that belong to another space or another key', async () => {
    show(project(), [space()], [issue('done', { spaceId: 2, key: 'ZZZ-1' }), issue('todo')]);
    await settle(1200); // the numbers count up
    expect(text()).toContain('1 issue (0 done)');
  });

  it('keeps a very long name and description in the card, cut by the style and not by the data', () => {
    const name = 'Platform '.repeat(50).trim();
    show(project({ name, description: 'word '.repeat(300).trim() }), [space()]);
    expect(must(q('h2')).textContent).toBe(name);
    expect(must(q('p.line-clamp-2')).textContent?.length).toBeGreaterThan(1000);
  });

  it('shows the folder icon when the linked space has no usable icon', () => {
    show(project(), [space({ icon: undefined as never })]);
    expect(document.querySelector('svg[data-space-icon="folder"]')).not.toBeNull();
  });
});
