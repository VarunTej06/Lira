import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import type { Issue } from '../../types/issue';
import { byText, choose, cleanup, click, mount, q, qa, settle, typeInto } from '../../test/render';
import { makeIssue } from '../../test/factories';
import { loadDirectory, loadStandups, saveStandups } from '../../utils/standupUtils';
import type { Standup, StandupScope } from '../../utils/standupUtils';
import { must } from '../../utils/must';
import { addPerson, createTeam, loadPeople, setTeamMembers } from '../../utils/peopleStore';

const everything = vi.hoisted(() => ({ list: [] as Issue[] }));
vi.mock('../../hooks/useIssues', () => ({ useAllIssues: () => everything.list }));
const notifySaved = vi.hoisted(() => vi.fn());
vi.mock('../common/savedToastStore', () => ({ notifySaved }));
vi.mock('../common/DatePicker', () => ({
  DatePicker: ({ value, onChange, 'aria-label': label }: { value: string; onChange: (v: string) => void; 'aria-label'?: string }) => <input aria-label={label} value={value} onChange={e => onChange(e.target.value)} />,
}));

import { StandupModal } from './StandupModal';

const SCOPE: StandupScope = { type: 'space', id: 'space:1', name: 'Alpha', spaceId: 1 };

beforeEach(() => {
  localStorage.clear();
  notifySaved.mockClear();
  everything.list = [
    makeIssue({ spaceId: 1, assignee: 'Asha Rao', assigneeInitials: 'AR', status: 'inprogress' }),
    makeIssue({ spaceId: 1, assignee: 'Ben Cole', assigneeInitials: 'BC', status: 'todo' }),
  ];
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function open(scope: StandupScope = SCOPE) {
  const onClose = vi.fn();
  mount(<StandupModal isOpen onClose={onClose} scope={scope} />);
  await settle();
  return onClose;
}
const goTo = async (label: RegExp) => { await click(byText('button', label)); await settle(); };
const emailBox = (name: string) => must(qa<HTMLInputElement>('input[placeholder="email@company.com"]')[name === 'AR' ? 0 : 1]);
const fillEmails = async () => {
  await goTo(/Team \(/);
  await typeInto(emailBox('AR'), 'asha@x.co');
  await typeInto(emailBox('BC'), 'ben@x.co');
  await goTo(/Schedule/);
};

describe('StandupModal', () => {
  it('shows the scope, the ticket and people counts and starts on the agenda', async () => {
    await open();
    const text = document.body.textContent ?? '';
    expect(text).toContain('Standup call');
    expect(text).toContain('Alpha');
    expect(text).toContain('2 tickets · 2 people');
    expect(text).toContain('Team (2)');
  });

  it('has the right team note for each kind of scope', async () => {
    await open({ type: 'sprint', id: 'sprint:2026-11:all', name: 'November', sprint: '2026-11' });
    await goTo(/Team \(/);
    expect(document.body.textContent).toContain('The sprint team is everyone with a ticket in it');
  });

  it('team: edits the name and email of a person and remembers them', async () => {
    await open();
    await goTo(/Team \(/);
    await typeInto(emailBox('AR'), 'asha@x.co');
    expect(loadDirectory().AR?.email).toBe('asha@x.co');
    expect(must(qa<HTMLInputElement>('input[placeholder="email@company.com"]')[0]).value).toBe('asha@x.co');
  });

  it('team: unticking a person leaves them out of the invite count', async () => {
    await open();
    await fillEmails();
    expect(document.body.textContent).toContain('2 of 2 people have an email');
    await goTo(/Team \(/);
    await click(q('input[aria-label^="Invite "]'));
    await goTo(/Schedule/);
    expect(document.body.textContent).toContain('1 of 1 people have an email');
  });

  it('team: adds a person by email, then removes them again', async () => {
    await open();
    await goTo(/Team \(/);
    await typeInto(q<HTMLInputElement>('#team-tab-name'), 'Cara');
    await typeInto(q<HTMLInputElement>('#team-tab-email'), 'cara@x.co');
    await click(byText('button', /Add$/));
    expect(document.body.textContent).toContain('Team (3)');
    expect(must(q<HTMLInputElement>('#team-tab-email')).value).toBe('');
    await click(q('button[aria-label^="Remove Cara"]'));
    expect(document.body.textContent).toContain('Team (2)');
  });

  it('team: refuses an invalid email and says so', async () => {
    await open();
    await goTo(/Team \(/);
    await typeInto(q<HTMLInputElement>('#team-tab-email'), 'not-an-email');
    await click(byText('button', /Add$/));
    expect(document.body.textContent).toContain('Enter a valid email address');
    expect(document.body.textContent).toContain('Team (2)');
  });

  const withTeam = () => {
    addPerson('Cara Diaz', 'cara@x.co'); addPerson('Dev Eno', 'dev@x.co'); createTeam('Core');
    const core = must(loadPeople().teams[0]);
    setTeamMembers(core.id, ['cara-diaz', 'dev-eno']);
    return core;
  };
  const addFromList = async (value: string) => {
    await choose(q<HTMLSelectElement>('#team-tab-choice'), value);
    await click(byText('button', /Add to call/));
  };

  it('team: adds a whole team, whose members join the call and are invited, then removes it', async () => {
    const core = withTeam();
    await open();
    await goTo(/Team \(/);
    expect(qa('#team-tab-choice option').map(o => o.textContent)).toEqual(['Choose from saved people and teams', 'Team: Core', 'Cara Diaz', 'Dev Eno']);
    await addFromList(`team:${core.id}`);
    expect(document.body.textContent).toContain('Team (4)');
    expect(document.body.textContent).toContain('Team: Core');
    expect(qa<HTMLInputElement>('input[aria-label^="Invite "]').every(i => i.checked)).toBe(true);
    expect(localStorage.getItem('lira_scope_teams:space:1')).toBe(JSON.stringify([core.id]));
    await click(q('button[aria-label="Remove team Core from this call"]'));
    expect(document.body.textContent).toContain('Team (2)');
    expect(localStorage.getItem('lira_scope_teams:space:1')).toBe('[]');
  });

  it('team: lists a person once when they are on a team and were added directly', async () => {
    const core = withTeam();
    await open();
    await goTo(/Team \(/);
    await addFromList('person:cara-diaz');
    await addFromList(`team:${core.id}`);
    expect(qa('input[aria-label="Invite Cara Diaz"]')).toHaveLength(1);
    expect(document.body.textContent).toContain('Team (4)');
  });

  it('team: still lists a team linked earlier when the call is opened again', async () => {
    const core = withTeam();
    localStorage.setItem('lira_scope_teams:space:1', JSON.stringify([core.id]));
    await open();
    expect(document.body.textContent).toContain('Team (4)');
  });

  it('error: says so when the chosen team was deleted meanwhile, and adds no one', async () => {
    const core = withTeam();
    await open();
    await goTo(/Team \(/);
    localStorage.setItem('lira_teams', '[]');
    await addFromList(`team:${core.id}`);
    expect(document.body.textContent).toContain('That team no longer exists.');
    expect(document.body.textContent).toContain('Team (2)');
  });

  it('team: an empty team says there are no assignees yet', async () => {
    everything.list = [];
    await open();
    await goTo(/Team \(/);
    expect(document.body.textContent).toContain('No assignees yet.');
  });

  it('schedule: an invite needs a person with an email, and sends you to the team tab', async () => {
    await open();
    await goTo(/Schedule/);
    await click(byText('button', /Google Meet invite/));
    expect(document.body.textContent).toContain('Add email addresses for the team');
    expect(byText('button', /Team \(/)?.className).toContain('text-lira-blue');
    expect(q('#team-tab-name')).not.toBeNull();
  });

  it('schedule: the Google invite opens a prefilled event for everyone and saves the call', async () => {
    const open_ = vi.spyOn(window, 'open').mockReturnValue(null);
    await open();
    await fillEmails();
    await click(byText('button', /Google Meet invite/));
    expect(open_).toHaveBeenCalledTimes(1);
    const url = String(open_.mock.calls[0][0]);
    expect(url).toContain('calendar.google.com');
    expect(decodeURIComponent(url)).toContain('asha@x.co');
    expect(document.body.textContent).toContain('Google Calendar opened with 2 guests');
    expect(loadStandups()).toHaveLength(1);
    expect(loadStandups()[0].platform).toBe('meet');
  });

  it('schedule: the Teams invite opens the Teams scheduler', async () => {
    const open_ = vi.spyOn(window, 'open').mockReturnValue(null);
    await open();
    await fillEmails();
    await click(byText('button', /Microsoft Teams invite/));
    expect(String(open_.mock.calls[0][0])).toContain('teams.microsoft.com');
    expect(document.body.textContent).toContain('Teams scheduler opened with 2 attendees');
    expect(loadStandups()[0].platform).toBe('teams');
  });

  it('schedule: downloads a calendar file named after the scope', async () => {
    const names: string[] = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    await open();
    await fillEmails();
    await click(byText('button', /Download \.ics/));
    expect(names).toEqual(['Alpha-standup.ics']);
    expect(document.body.textContent).toContain('Calendar file downloaded');
    expect(loadStandups()).toHaveLength(1);
  });

  it('schedule: Save call stores the call with its settings, the list shows it and it can be removed', async () => {
    await open();
    await goTo(/Schedule/);
    await typeInto(q<HTMLInputElement>('#schedule-tab-title'), 'Morning sync');
    await choose(q<HTMLSelectElement>('#schedule-tab-length'), '30');
    await choose(q<HTMLSelectElement>('#schedule-tab-repeats'), 'weekly');
    await choose(q<HTMLSelectElement>('#schedule-tab-meeting-tool-your-team'), 'teams');
    await typeInto(q<HTMLInputElement>('#schedule-tab-meeting-link-optional-paste'), 'https://teams.example.com/j/1');
    await typeInto(q<HTMLInputElement>('#schedule-tab-time'), '09:30');
    await click(byText('button', /Save call/));
    expect(notifySaved).toHaveBeenCalledWith('Standup saved');
    expect(loadStandups()[0]).toMatchObject({ title: 'Morning sync', duration: 30, repeat: 'weekly', platform: 'teams', time: '09:30', link: 'https://teams.example.com/j/1' });
    expect(document.body.textContent).toContain('Scheduled calls');
    expect(q<HTMLAnchorElement>('a[href="https://teams.example.com/j/1"]')).not.toBeNull();
    await click(q('button[aria-label="Remove Morning sync"]'));
    expect(loadStandups()).toHaveLength(0);
    expect(document.body.textContent).not.toContain('Scheduled calls');
  });

  it('schedule: an unsafe meeting link gets no Join button', async () => {
    const bad: Standup = { id: 's1', scopeId: 'space:1', title: 'Bad link', startDate: '2026-12-01', time: '10:00', duration: 15, repeat: 'none', platform: 'other', link: 'javascript:alert(1)', memberKeys: [], createdAt: '2026-11-01T00:00:00.000Z' };
    saveStandups([bad]);
    await open();
    await goTo(/Schedule/);
    expect(document.body.textContent).toContain('Bad link');
    expect(q('a[href^="javascript"]')).toBeNull();
    expect(byText('a', /Join/)).toBeUndefined();
  });

  it('schedule: the email button hands over a mail draft', async () => {
    const setHref = vi.fn();
    const real = window.location;
    vi.stubGlobal('location', { ...real, set href(v: string) { setHref(v); } });
    await open();
    await fillEmails();
    await click(byText('button', /Email the team/));
    expect(String(setHref.mock.calls[0][0])).toMatch(/^mailto:/);
  });

  it('schedule: starts an instant meeting in a new tab', async () => {
    const open_ = vi.spyOn(window, 'open').mockReturnValue(null);
    await open();
    await goTo(/Schedule/);
    await click(byText('button', /instant Google Meet/));
    expect(open_).toHaveBeenCalledWith('https://meet.google.com/new', '_blank', 'noopener');
  });

  it('schedule: lists who is missing an email and links to the team tab', async () => {
    await open();
    await goTo(/Schedule/);
    expect(document.body.textContent).toContain('0 of 2 people have an email');
    expect(document.body.textContent).toContain('Missing:');
    await click(byText('button', 'add emails'));
    expect(q('#team-tab-name')).not.toBeNull();
  });

  it('agenda: notes are kept for the day and the agenda can be copied', async () => {
    const write = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: write } });
    await open();
    await typeInto(q<HTMLTextAreaElement>('textarea'), 'Talk about release');
    await click(byText('button', /Copy/));
    await act(async () => { await Promise.resolve(); });
    expect(write).toHaveBeenCalledWith(expect.stringContaining('Talk about release'));
  });

  it('agenda: says so when copying fails', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async () => { throw new Error('denied'); }) } });
    await open();
    await click(byText('button', /Copy/));
    await act(async () => { await Promise.resolve(); });
    expect(document.body.textContent).toContain('Could not copy');
  });

  it('agenda: By person lists each person with their tickets and opens one on click after closing', async () => {
    const seen: Issue[] = [];
    const listener = (e: Event) => { seen.push((e as CustomEvent<Issue>).detail); };
    window.addEventListener('lira-open-issue', listener);
    const onClose = await open();
    await click(byText('button', /By person/i));
    await click(byText('button', /By status/i));
    expect(document.body.textContent).toContain('Today');
    await click(q('button.truncate.text-left'));
    expect(onClose).toHaveBeenCalledTimes(1);
    await settle(250);
    window.removeEventListener('lira-open-issue', listener);
    expect(seen).toHaveLength(1);
  });

  it('agenda: with no assigned tickets the By person view says so', async () => {
    everything.list = [makeIssue({ spaceId: 1 })];
    await open();
    await click(byText('button', /By person/i));
    await click(byText('button', /By status/i));
    expect(document.body.textContent).toContain('Unassigned');
  });
  describe('with tickets from two spaces', () => {
    const PROJECT: StandupScope = { type: 'project', id: 'project:p', name: 'Project', spaceId: 1, projectKey: 'ZED' };
    beforeEach(() => {
      everything.list = [
        makeIssue({ spaceId: 1, key: 'ONE-1', title: 'First', assignee: 'Asha Rao', assigneeInitials: 'AR', status: 'inprogress' }),
        makeIssue({ spaceId: 2, key: 'ZED-2', title: 'Second', assignee: 'Ben Cole', assigneeInitials: 'BC', status: 'todo' }),
      ];
    });
    const tile = (label: string) => must(byText('div', label)).previousElementSibling?.textContent;

    it('agenda: By space groups the tickets under each space and can be switched on with By status', async () => {
      await open(PROJECT);
      await click(byText('button', /By space/i));
      expect(qa('section[aria-label]').map(e => e.getAttribute('aria-label'))).toEqual(['Space 1', 'Space 2']);
      expect(must(q('[aria-label="Space 1"]')).textContent).toContain('ONE-1');
      expect(must(q('[aria-label="Space 1"]')).textContent).toContain('Needs an update');
      expect(must(byText('button', /By status/i)).getAttribute('aria-pressed')).toBe('true');
    });

    it('agenda: edge case: refuses to switch off the last grouping', async () => {
      await open(PROJECT);
      await click(byText('button', /By status/i));
      expect(must(byText('button', /By status/i)).getAttribute('aria-pressed')).toBe('true');
    });

    it('agenda: the spaces filter narrows the counts and the copied call notes, and clearing brings everything back', async () => {
      const write = vi.fn(async (_text: string) => undefined);
      vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: write } });
      await open(PROJECT);
      expect(tile('In progress')).toBe('1');
      await click(q('[data-testid=filter-spaces]'));
      await settle();
      await click(qa('[aria-label="Spaces filter"] input[type=checkbox]')[1]);
      await settle();
      expect(tile('In progress')).toBe('0');
      expect(tile('To do / backlog')).toBe('1');
      await click(byText('button', /By space/i));
      await click(byText('button', /Copy/));
      await act(async () => { await Promise.resolve(); });
      const text = String(write.mock.calls[0]?.[0]);
      expect(text).toContain('Space 2 (1)');
      expect(text).not.toContain('ONE-1');
    });
  });
});
