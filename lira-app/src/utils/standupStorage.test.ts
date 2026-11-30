import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeIssue } from '../test/factories';
import { must } from './must';
import { addPerson, createTeam, loadPeople, removeTeam, setTeamMembers } from './peopleStore';
import {
  addScopeExtra, addScopeTeam, agendaText, buildAgenda, CALL_SHORT, downloadText, inviteDescription, loadDirectory, loadScopeExtras, loadScopeTeams, loadStandups,
  PLATFORM_LABEL, removeScopeExtra, removeScopeTeam, saveDirectory, saveStandups, type Standup, type StandupScope,
} from './standupUtils';

const NOW = new Date('2026-11-10T12:00:00').getTime();
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW - days * DAY);
const standup: Standup = {
  id: 's1', scopeId: 'space:1', title: 'Daily standup', startDate: '2026-11-11', time: '09:30', duration: 15,
  repeat: 'weekdays', platform: 'meet', link: '', memberKeys: [], createdAt: '2026-11-01T00:00:00.000Z',
};

describe('the call notes and the invite text', () => {
  const scoped = [
    makeIssue({ key: 'A-1', title: 'Late one', status: 'todo', dueDate: ago(3), assigneeInitials: 'AB' }),
    makeIssue({ key: 'A-2', title: 'Working', status: 'inprogress', assigneeInitials: 'VY', updatedAt: ago(0) }),
    makeIssue({ key: 'A-3', title: 'Shipped', status: 'done', updatedAt: ago(0) }),
    makeIssue({ key: 'A-4', title: 'Later', status: 'backlog', updatedAt: ago(0) }),
  ];
  const agenda = buildAgenda(scoped, scoped, NOW);

  it('lists each group with its tickets, names who has them, and adds the notes last', () => {
    const text = agendaText('Space A', agenda, '  agreed to ship  ');
    expect(text).toContain('Call notes: Space A,');
    expect(text).toContain('Needs an update:\n  - A-1 Late one: Overdue by 3d');
    expect(text).toContain('In progress:\n  - A-2 Working (VY)');
    expect(text).toContain('Done in the last 24h:\n  - A-3 Shipped');
    expect(text).toContain('Backlog (top):\n  - A-4 Later');
    expect(text.endsWith('Notes:\nagreed to ship\n')).toBe(true);
  });

  it('leaves out groups with nothing in them and blank notes', () => {
    const text = agendaText('Empty', buildAgenda([], [], NOW), '   ');
    expect(text).not.toContain('In progress');
    expect(text).not.toContain('Notes:');
  });

  it('writes the invite with the join link, or a hint for Meet, and the counts', () => {
    const withLink = inviteDescription('Space A', agenda, 'teams', 'https://t.example/x', 'Sprint call');
    expect(withLink).toContain('Sprint call for Space A (scheduled from Lira).');
    expect(withLink).toContain('Join: https://t.example/x');
    expect(withLink).toContain('A-1 Late one: Overdue by 3d');
    expect(withLink).toContain('In progress: 1');
    expect(withLink).toContain('Overdue: 1');
    expect(inviteDescription('S', agenda, 'meet', '')).toContain('A Google Meet link is added by Google Calendar.');
    expect(inviteDescription('S', buildAgenda([], [], NOW), 'other', '')).not.toContain('Tickets needing an update');
  });

  it('names the call for each kind of scope and each platform', () => {
    expect(CALL_SHORT.space).toBe('Standup');
    expect(PLATFORM_LABEL.teams).toBe('Microsoft Teams');
  });
});

describe('saved standups and the team directory', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('keeps the directory and the standups between visits', () => {
    saveDirectory({ AB: { key: 'AB', name: 'Alex B', email: 'a@x.com' } });
    saveStandups([standup]);
    expect(loadDirectory().AB.email).toBe('a@x.com');
    expect(loadStandups()).toEqual([standup]);
  });

  it('starts empty when nothing was saved, or when what was saved is damaged', () => {
    expect(loadDirectory()).toEqual({});
    expect(loadStandups()).toEqual([]);
    localStorage.setItem('lira_standups', '{not json');
    expect(loadStandups()).toEqual([]);
  });

  it('error: leaves out directory entries that do not fit the people schema, when reading and when saving', () => {
    localStorage.setItem('lira_team_directory', JSON.stringify({ AB: { key: 'AB', name: 'Alex B', email: 'a@x.com' }, XX: { key: 'XX', name: 'x'.repeat(81), email: 'x@x.com' }, YY: { key: 'YY', name: 'Y', email: 'bad', admin: true } }));
    expect(Object.keys(loadDirectory())).toEqual(['AB']);
    saveDirectory({ AB: { key: 'AB', name: 'Alex B', email: 'A@X.com' }, ZZ: { key: 'ZZ', name: 'Z', email: 'no' } });
    expect(JSON.parse(localStorage.getItem('lira_team_directory') ?? '')).toEqual({ AB: { key: 'AB', name: 'Alex B', email: 'a@x.com' } });
  });

  it('does not fail when the browser refuses to save', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    expect(() => saveStandups([standup])).not.toThrow();
    expect(loadStandups()).toEqual([]);
  });

  it('shares the added people of every space with a sprint across all spaces', () => {
    addScopeExtra({ type: 'space', id: 'space:1', name: 'A', spaceId: 1 }, 'ONE');
    addScopeExtra({ type: 'space', id: 'space:2', name: 'B', spaceId: 2 }, 'TWO');
    const everywhere: StandupScope = { type: 'sprint', id: 'sprint:2026-11:all', name: 'S', sprint: '2026-11' };
    expect(loadScopeExtras(everywhere).sort()).toEqual(['ONE', 'TWO']);
    removeScopeExtra(everywhere, 'ONE');
    expect(loadScopeExtras(everywhere)).toEqual(['TWO']);
  });
});

describe('teams linked to a call', () => {
  beforeEach(() => localStorage.clear());
  const space1: StandupScope = { type: 'space', id: 'space:1', name: 'A', spaceId: 1 };
  const project: StandupScope = { type: 'project', id: 'project:p', name: 'P', spaceId: 1 };
  const sprint1: StandupScope = { type: 'sprint', id: 'sprint:2026-11:1', name: 'S', sprint: '2026-11', spaceId: 1 };
  const everywhere: StandupScope = { type: 'sprint', id: 'sprint:2026-11:all', name: 'S', sprint: '2026-11' };
  const team = (name: string) => { createTeam(name); return must(loadPeople().teams.find(t => t.name === name)); };

  it('links a team to the scope, which a project and a sprint of the same space also see', () => {
    const core = team('Core');
    expect(addScopeTeam(space1, core.id)).toEqual({ ok: true });
    expect(loadScopeTeams(space1).map(t => t.name)).toEqual(['Core']);
    expect(loadScopeTeams(project).map(t => t.name)).toEqual(['Core']);
    expect(loadScopeTeams(sprint1).map(t => t.name)).toEqual(['Core']);
  });

  it('shows the teams of every space on a sprint across all spaces, each once', () => {
    const core = team('Core');
    const ops = team('Ops');
    addScopeTeam(space1, core.id);
    addScopeTeam({ ...space1, id: 'space:2', spaceId: 2 }, core.id);
    addScopeTeam({ ...space1, id: 'space:2', spaceId: 2 }, ops.id);
    expect(loadScopeTeams(everywhere).map(t => t.name).sort()).toEqual(['Core', 'Ops']);
    expect(removeScopeTeam(everywhere, core.id)).toEqual({ ok: true });
    expect(loadScopeTeams(everywhere).map(t => t.name)).toEqual(['Ops']);
    expect(loadScopeTeams(space1)).toEqual([]);
  });

  it('keeps the members of a team that is linked, and stops when the team is removed', () => {
    addPerson('Ana', 'a@x.co');
    const core = team('Core');
    setTeamMembers(core.id, ['ana']);
    addScopeTeam(space1, core.id);
    expect(loadScopeTeams(space1)[0]?.memberKeys).toEqual(['ana']);
    removeTeam(core.id);
    expect(loadScopeTeams(space1)).toEqual([]);
  });

  it('edge case: stand-up data saved before teams existed still reads as no teams and the same people', () => {
    localStorage.setItem('lira_scope_team:space:1', JSON.stringify(['ONE']));
    expect(loadScopeTeams(space1)).toEqual([]);
    expect(loadScopeExtras(space1)).toEqual(['ONE']);
  });

  it('error: refuses a team that does not exist and links nothing', () => {
    expect(addScopeTeam(space1, 'no-such-team')).toEqual({ ok: false, error: 'That team no longer exists.' });
    expect(loadScopeTeams(space1)).toEqual([]);
  });
});

describe('saving an invite file', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('hands the text to the browser under the given name and frees the link', () => {
    const revoke = vi.fn();
    let made: Blob | undefined;
    vi.stubGlobal('URL', { createObjectURL: (b: Blob) => { made = b; return 'blob:x'; }, revokeObjectURL: revoke });
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    downloadText('standup.ics', 'BEGIN:VCALENDAR');
    expect(names).toEqual(['standup.ics']);
    expect(made?.type).toBe('text/calendar;charset=utf-8');
    expect(revoke).toHaveBeenCalledWith('blob:x');
  });
});
