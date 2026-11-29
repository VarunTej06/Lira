import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../db/db';
import type { Issue } from '../../types/issue';
import { byText, choose, cleanup, click, mount, q, qa, settle } from '../../test/render';
import { makeSpace } from '../../test/factories';
import { must } from '../../utils/must';
import { PhaseBadge, SprintChip, SprintFilterBar, SprintSelect, TicketRow } from './sprintParts';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 9, 10, 0, 0));
  await db.issues.clear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

let n = 800;
const t = (over: Partial<Issue> = {}) => ({ id: ++n, key: `SP-${n}`, title: `Part ${n}`, status: 'todo', sprint: '2026-11', type: 'task', spaceId: 1, activity: [], ...over }) as unknown as Issue;

describe('PhaseBadge and SprintChip', () => {
  it('names the phase of a sprint: upcoming, active, completed period', () => {
    mount(<><PhaseBadge sprint="2026-12" /><PhaseBadge sprint="2026-11" /><PhaseBadge sprint="2026-10" /></>);
    expect(qa('span').map(s => s.textContent)).toEqual(['Upcoming', 'Active', 'Completed period']);
  });

  it('a chip shows the short sprint name and the carried marker only when carried', () => {
    mount(<><SprintChip sprint="2026-11" /><SprintChip sprint="2026-10" carried /></>);
    const chips = qa('span[title$="Sprint"]');
    expect(chips[0].textContent).not.toContain('↻');
    expect(chips[1].textContent).toContain('↻');
  });
});

describe('SprintSelect', () => {
  it('lists newest first, marks the current sprint and reports a choice', async () => {
    const onChange = vi.fn();
    mount(<SprintSelect value="2026-11" options={['2026-10', '2026-11', '2026-12']} onChange={onChange} allLabel="Everything" title="Pick" />);
    const labels = qa('option').map(o => o.textContent);
    expect(labels[0]).toBe('Everything');
    expect(labels[1]).toContain('December 2026');
    expect(labels.find(l => l?.includes('November'))).toContain('(current)');
    await choose(q<HTMLSelectElement>('select[aria-label="Pick"]'), '2026-10');
    expect(onChange).toHaveBeenCalledWith('2026-10');
  });
});

describe('SprintFilterBar', () => {
  const show = (value: string, onManage?: () => void) => {
    const onChange = vi.fn();
    mount(<SprintFilterBar value={value} options={['2026-10', '2026-11', '2026-12']} onChange={onChange} onManage={onManage} />);
    return onChange;
  };

  it('All, Current and Next choose those sprints', async () => {
    const onChange = show('all');
    await click(byText('button', 'All'));
    expect(onChange).toHaveBeenLastCalledWith('all');
    await click(byText('button', /^Current/));
    expect(onChange).toHaveBeenLastCalledWith('2026-11');
    await click(byText('button', 'Next'));
    expect(onChange).toHaveBeenLastCalledWith('2026-12');
  });

  it('the picker offers the sprints and Plan sprints appears only when it can be used', async () => {
    const onManage = vi.fn();
    const onChange = show('2026-10', onManage);
    await choose(q<HTMLSelectElement>('select'), '2026-12');
    expect(onChange).toHaveBeenCalledWith('2026-12');
    await click(byText('button', /Plan sprints/));
    expect(onManage).toHaveBeenCalledTimes(1);
    cleanup();
    show('all');
    expect(byText('button', /Plan sprints/)).toBeUndefined();
  });

  it('a value that is not a listed sprint shows the picker at its heading', () => {
    show('2030-01');
    expect(must(q<HTMLSelectElement>('select')).value).toBe('all');
  });
});

describe('TicketRow', () => {
  const show = (issue: Issue, over: Partial<Parameters<typeof TicketRow>[0]> = {}) => {
    const onClick = vi.fn();
    mount(<TicketRow issue={issue} sprintOptions={['2026-10', '2026-11', '2026-12']} onClick={onClick} {...over} />);
    return onClick;
  };

  it('shows the key, a Blocked tag and the sprint chip when asked', () => {
    show(t({ key: 'SP-1', blocked: true }), { showSprint: true });
    expect(document.body.textContent).toContain('SP-1');
    expect(document.body.textContent).toContain('Blocked');
    expect(q('span[title="November 2026 Sprint"]')).not.toBeNull();
  });

  it('a carried-over ticket says where it came from', () => {
    show(t({ sprintHistory: ['2026-10'] } as Partial<Issue>));
    expect(q('span[title^="Carried over from"]')?.textContent).toContain('carried');
  });

  it('shows the space when asked and ticks without opening the ticket', async () => {
    const onToggleSelect = vi.fn();
    const issue = t({ key: 'SP-2' });
    const onClick = show(issue, { space: makeSpace({ id: 1, name: 'Alpha', key: 'ALP' }), showSpace: true, onToggleSelect, selected: false });
    expect(document.body.textContent).toContain('ALP');
    await click(q('input[aria-label="Select SP-2"]'));
    expect(onToggleSelect).toHaveBeenCalledWith(issue);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('a click on the title opens the ticket', async () => {
    const issue = t({ title: 'Open this' });
    const onClick = show(issue);
    await click(q('button[title="Open this"]'));
    expect(onClick).toHaveBeenCalledWith(issue);
  });

  it('moving a ticket to another sprint saves it with its history', async () => {
    const issue = t({ sprint: '2026-11' });
    await db.issues.add(issue);
    show(issue);
    await choose(q<HTMLSelectElement>('select[aria-label="Move to sprint"]'), '2026-12');
    await settle();
    const saved = await db.issues.get(must(issue.id));
    expect(saved?.sprint).toBe('2026-12');
    expect(saved?.sprintHistory).toEqual(['2026-11']);
  });
});
