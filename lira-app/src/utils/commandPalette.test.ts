import { describe, expect, it, vi } from 'vitest';
import { makeIssue, makeSpace } from '../test/factories';
import { actionCommands, createCommands, pageCommands, parseCreate, projectCommands, rank, scoreOf, spaceCommands, sprintCommands, ticketCommands, type Command } from './commandPalette';
import { must } from './must';

const cmd = (label: string, over: Partial<Command> = {}): Command => ({ id: label, group: 'Go to', label, run: () => undefined, ...over });

describe('scoring a command for a search', () => {
  it('scores a label that starts with the word above a word inside it, above a text that merely contains it', () => {
    const start = scoreOf(cmd('Roadmaps'), 'road'); const word = scoreOf(cmd('All roadmaps'), 'road'); const inside = scoreOf(cmd('Abroad'), 'road');
    expect(start).toBeGreaterThan(word); expect(word).toBeGreaterThan(inside); expect(inside).toBeGreaterThan(0);
  });
  it('needs every word to match, in the label, the detail or the keywords, in any case', () => {
    const c = cmd('Create a ticket', { keywords: 'new add issue' });
    expect(scoreOf(c, 'CREATE ticket')).toBeGreaterThan(0);
    expect(scoreOf(c, 'new issue')).toBeGreaterThan(0);
    expect(scoreOf(c, 'create banana')).toBe(0);
    expect(scoreOf(cmd('Lira', { detail: 'LIRA' }), 'lira')).toBeGreaterThan(0);
  });
  it('matches letters in order only for three letters or more, and treats an empty search as matching everything', () => {
    expect(scoreOf(cmd('Dashboards'), 'dbd')).toBeGreaterThan(0);
    expect(scoreOf(cmd('Dashboards'), 'db')).toBe(0);
    expect(scoreOf(cmd('Dashboards'), '   ')).toBe(1);
    expect(scoreOf(cmd('Dashboards'), 'xyz')).toBe(0);
    expect(scoreOf(cmd('Storyboards', { keywords: 'storyboard brainstorm' }), 'brn')).toBe(0); // letters in order are tried on the label only, never on hidden keywords
    expect(scoreOf(cmd('Story boxes', { keywords: 'estimate points planning poker' }), 'mind')).toBe(0);
    expect(scoreOf(cmd('CRS-1 MLOps Specialization: DeepLearning.AI', { group: 'Tickets' }), 'mind')).toBe(0); // a long ticket title would match by chance
    expect(scoreOf(cmd('CRS-1 MLOps Specialization: DeepLearning.AI', { group: 'Tickets' }), 'deeplearning')).toBeGreaterThan(0);
  });
});

describe('ranking', () => {
  const all = [cmd('Projects'), cmd('Roadmaps'), cmd('Sprints'), cmd('Lira', { group: 'Spaces', detail: 'LIRA' }), cmd('Create a ticket', { group: 'Actions' })];
  it('lists everything in group order when nothing is typed, keeping the order given within a group', () => {
    expect(rank(all, '').map(c => c.label)).toEqual(['Projects', 'Roadmaps', 'Sprints', 'Lira', 'Create a ticket']);
    expect(rank(all, '   ').length).toBe(5);
  });
  it('lists only matches, best first inside each group', () => {
    const out = rank([cmd('All roadmaps'), cmd('Roadmaps'), cmd('Abroad')], 'road');
    expect(out.map(c => c.label)).toEqual(['Roadmaps', 'All roadmaps', 'Abroad']);
    expect(rank(all, 'zzzz')).toEqual([]);
  });
  it('shows at most so many of each group', () => {
    const many = Array.from({ length: 20 }, (_, i) => cmd(`Page ${i}`));
    expect(rank(many, '', 8)).toHaveLength(8);
    expect(rank(many, 'page', 5)).toHaveLength(5);
  });
});

describe('the commands', () => {
  it('has a page for each place, and Settings, Calls and Users and teams only in the hosted edition', () => {
    const labels = (hosted: boolean) => pageCommands(() => undefined, hosted).map(c => c.label);
    expect(labels(false)).toEqual(expect.arrayContaining(['For you', 'Projects', 'Storyboards', 'Story boxes', 'Filters']));
    expect(labels(false)).not.toContain('Calls');
    expect(labels(false)).not.toContain('Settings');
    expect(labels(true)).toEqual(expect.arrayContaining(['Settings', 'Calls', 'Users and teams']));
  });
  it('goes to the page, and to a space\'s board', () => {
    const go = vi.fn();
    must(pageCommands(go, false).find(c => c.label === 'Sprints')).run();
    spaceCommands([makeSpace({ id: 3, key: 'ABC', name: 'Alpha' })], go)[0].run();
    expect(go.mock.calls.map(c => c[0])).toEqual(['/sprints', expect.stringContaining('/space/ABC/')]);
  });
  it('lists tickets only when something is typed, finds them by key or title, and opens the one chosen', () => {
    const open = vi.fn();
    const issues = [makeIssue({ id: 1, key: 'LIRA-12', title: 'Fix the board' }), makeIssue({ id: 2, key: 'LIRA-13', title: 'Write docs' })];
    expect(ticketCommands(issues, '', open)).toEqual([]);
    const found = rank(ticketCommands(issues, 'lira-13', open), 'lira-13');
    expect(found.map(c => c.label)).toEqual(['LIRA-13 Write docs']);
    found[0].run();
    expect(open).toHaveBeenCalledWith(issues[1]);
    expect(rank(ticketCommands(issues, 'docs', open), 'docs').map(c => c.label)).toEqual(['LIRA-13 Write docs']);
  });
  it('runs the two actions it is given', () => {
    const createTicket = vi.fn(); const createSpace = vi.fn();
    const [a, b] = actionCommands({ createTicket, createSpace });
    a.run(); b.run();
    expect(createTicket).toHaveBeenCalledTimes(1); expect(createSpace).toHaveBeenCalledTimes(1);
  });
});

describe('jumping to projects and sprints', () => {
  it('opens a project by its id and a sprint by its key, under their own groups', () => {
    const go = vi.fn();
    const [p] = projectCommands([{ id: 'p 1', name: 'Payments', key: 'PAY', description: '', lead: '', spaceId: 1, createdAt: '' }], go);
    const [s] = sprintCommands(['2026-12'], go, key => `Sprint ${key}`);
    p.run(); s.run();
    expect([p.group, p.label, s.group, s.label]).toEqual(['Projects', 'Payments', 'Sprints', 'Sprint 2026-12']);
    expect(go.mock.calls.map(c => c[0])).toEqual(['/projects/p%201', '/sprints/2026-12']);
  });
  it('lists no project or sprint when there are none', () => {
    expect(projectCommands([], vi.fn())).toEqual([]);
    expect(sprintCommands([], vi.fn())).toEqual([]);
  });
  it('puts the ticket whose key is typed exactly above the ones whose key only starts with it', () => {
    const issues = [makeIssue({ id: 1, key: 'LIRA-123', title: 'Other' }), makeIssue({ id: 2, key: 'LIRA-12', title: 'Wanted' })];
    expect(rank(ticketCommands(issues, 'lira-12', vi.fn()), 'lira-12').map(c => c.label)).toEqual(['LIRA-12 Wanted', 'LIRA-123 Other']);
  });
});

describe('"create <type> in <space>"', () => {
  it('reads the type and the space key, with or without "in", "new" or "add", in any case', () => {
    expect(parseCreate('Create bug in CERT')).toEqual({ type: 'bug', spaceKey: 'CERT' });
    expect(parseCreate('new task cert')).toEqual({ type: 'task', spaceKey: 'cert' });
    expect(parseCreate('add an epic in')).toEqual({ type: 'epic', spaceKey: '' });
    expect(parseCreate('create subtask')).toEqual({ type: 'subtask', spaceKey: '' });
    expect(parseCreate('create bug inbox')).toEqual({ type: 'bug', spaceKey: 'inbox' });
  });
  it('refuses anything else: an unknown type, extra words, or no command at all', () => {
    expect(parseCreate('create story in CERT')).toBeNull();
    expect(parseCreate('create bug in CERT now')).toBeNull();
    expect(parseCreate('bug in CERT')).toBeNull();
    expect(parseCreate('')).toBeNull();
  });
  it('offers the spaces whose key starts with what is typed, the exact key first, and creates the type there', () => {
    const create = vi.fn();
    const spaces = [makeSpace({ id: 1, key: 'CERTX', name: 'Cert extra' }), makeSpace({ id: 2, key: 'CERT', name: 'Certificates' }), makeSpace({ id: 3, key: 'OPS', name: 'Ops' })];
    const out = createCommands('create bug in cert', spaces, create);
    expect(out.map(c => c.label)).toEqual(['Create a bug in CERT', 'Create a bug in CERTX']);
    expect(rank(out, 'create bug in cert').map(c => c.label)).toEqual(['Create a bug in CERT', 'Create a bug in CERTX']);
    out[0].run();
    expect(create).toHaveBeenCalledWith('bug', 2);
  });
  it('offers every space (up to a few) when no key is typed, and nothing when no space matches', () => {
    const spaces = Array.from({ length: 9 }, (_, i) => makeSpace({ id: i + 1, key: `S${i}`, name: `Space ${i}` }));
    expect(createCommands('create task', spaces, vi.fn())).toHaveLength(5);
    expect(createCommands('create task in ZZZ', spaces, vi.fn())).toEqual([]);
    expect(createCommands('open the board', spaces, vi.fn())).toEqual([]);
  });
});
