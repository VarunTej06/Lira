import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../db/db';
import type { Issue } from '../../types/issue';
import { cleanup, click, mount, q, settle } from '../../test/render';
import { currentSprintKey } from '../../utils/sprintUtils';
import { useSprintData, useSprintMoves, useSprintSelection } from './useSprintData';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 9, 10, 0, 0));
  localStorage.clear();
  await db.issues.clear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

let n = 900;
const t = (status: string, over: Partial<Issue> = {}) => ({ id: ++n, key: `UD-${n}`, title: `Data ${n}`, status, sprint: '2026-11', type: 'task', spaceId: 1, createdAt: new Date(2026, 10, 1), activity: [], ...over }) as unknown as Issue;

function SprintDataView({ issues, scope, sprint }: { issues: Issue[]; scope: 'all' | number; sprint: string }) {
  const d = useSprintData(issues, scope, sprint);
  return <output data-testid="out">{JSON.stringify({ scoped: d.scoped.length, list: d.list.length, unfinished: d.unfinished.length, stranded: d.stranded.length, phase: d.phase, keys: d.keys })}</output>;
}
const out = () => JSON.parse(q('[data-testid="out"]')?.textContent ?? '{}');

describe('useSprintData', () => {
  it('leaves epics out and counts the tickets, the unfinished and the stranded ones', () => {
    mount(<SprintDataView scope="all" sprint="2026-11" issues={[t('done'), t('todo'), t('todo', { type: 'epic' }), t('todo', { sprint: '2026-09' })]} />);
    expect(out()).toMatchObject({ scoped: 3, list: 2, unfinished: 1, stranded: 1, phase: 'active' });
    expect(out().keys).toContain('2026-09');
  });

  it('only counts the chosen space', () => {
    mount(<SprintDataView scope={2} sprint="2026-11" issues={[t('todo', { spaceId: 1 }), t('todo', { spaceId: 2 })]} />);
    expect(out()).toMatchObject({ scoped: 1, list: 1 });
  });

  it('an empty workspace gives empty lists', () => {
    mount(<SprintDataView scope="all" sprint="2026-11" issues={[]} />);
    expect(out()).toMatchObject({ scoped: 0, list: 0, unfinished: 0, stranded: 0 });
  });
});

function SelectionView({ list, sprint }: { list: Issue[]; sprint: string }) {
  const s = useSprintSelection(sprint, 'all', list);
  return (
    <>
      <output data-testid="sel">{s.selectedIssues.map(i => i.key).join(',')}|{s.filter.statuses.join(',')}</output>
      <button type="button" data-testid="tick" onClick={() => { s.setSelected(new Set([must0(list[0].id)])); s.setFilter({ statuses: ['done'], spaceIds: [] }); }}>tick</button>
    </>
  );
}
const must0 = (v: number | undefined) => v ?? -1;

describe('useSprintSelection', () => {
  it('keeps the ticked tickets and the filter until the sprint changes, then starts again', async () => {
    const list = [t('todo'), t('todo')];
    const view = mount(<SelectionView list={list} sprint="2026-11" />);
    await click(q('[data-testid="tick"]'));
    expect(q('[data-testid="sel"]')?.textContent).toBe(`${list[0].key}|done`);
    view.rerender(<SelectionView list={list} sprint="2026-12" />);
    await settle();
    expect(q('[data-testid="sel"]')?.textContent).toBe('|');
  });
});

function MovesView({ stranded, selected, flash }: { stranded: Issue[]; selected: Issue[]; flash: (m: string) => void }) {
  const setSelected = vi.fn();
  const m = useSprintMoves(stranded, selected, setSelected, flash);
  return (
    <>
      <button type="button" data-testid="rescue" onClick={() => { void m.rescueStranded(); }}>rescue</button>
      <button type="button" data-testid="bulk" onClick={() => { void m.bulkMove('2026-12'); }}>bulk</button>
    </>
  );
}

describe('useSprintMoves', () => {
  it('rescuing stranded tickets moves them to the current sprint and says how many', async () => {
    const old = [t('todo', { sprint: '2026-08' }), t('todo', { sprint: '2026-09' })];
    await db.issues.bulkAdd(old);
    const flash = vi.fn();
    mount(<MovesView stranded={old} selected={[]} flash={flash} />);
    await click(q('[data-testid="rescue"]'));
    await settle();
    expect(flash).toHaveBeenCalledWith(`2 stranded tickets moved to November 2026 Sprint`);
    expect((await db.issues.toArray()).every(i => i.sprint === currentSprintKey())).toBe(true);
  });

  it('a bulk move says "1 ticket" in the singular', async () => {
    const one = t('todo');
    await db.issues.add(one);
    const flash = vi.fn();
    mount(<MovesView stranded={[]} selected={[one]} flash={flash} />);
    await click(q('[data-testid="bulk"]'));
    await settle();
    expect(flash).toHaveBeenCalledWith('1 ticket moved to December 2026 Sprint');
  });

  it('moving tickets that are not in the database moves none', async () => {
    const flash = vi.fn();
    mount(<MovesView stranded={[]} selected={[t('todo')]} flash={flash} />);
    await click(q('[data-testid="bulk"]'));
    await settle();
    expect(flash).toHaveBeenCalledWith('0 tickets moved to December 2026 Sprint');
    expect(await db.issues.count()).toBe(0);
  });
});
