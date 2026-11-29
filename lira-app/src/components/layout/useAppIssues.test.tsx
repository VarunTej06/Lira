import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, mount, q } from '../../test/render';
import { makeIssue } from '../../test/factories';
import type { Issue } from '../../types/issue';

let spaceData: Issue[] | undefined;
let allData: Issue[] | undefined;
vi.mock('../../hooks/useIssues', () => ({ useIssuesBySpace: () => spaceData, useAllIssues: () => allData }));
vi.mock('../../hooks/usePlannedSprints', () => ({ usePlannedSprints: () => ['2026-06'] }));

import { useAppIssues } from './useAppIssues';

afterEach(() => { cleanup(); spaceData = undefined; allData = undefined; });

function Probe({ filter = 'all' }: { filter?: string }) {
  const r = useAppIssues(1, filter);
  return <span data-testid="o">{JSON.stringify({ issues: r.issues.map(i => i.key), every: r.everyIssue.map(i => i.key), all: r.allIssues.length, keys: r.globalSprintKeys.includes('2026-06'), counts: r.globalSprintCounts['2026-06'] })}</span>;
}
const out = () => JSON.parse(q('[data-testid="o"]')?.textContent ?? '{}') as { issues: string[]; every: string[]; all: number; keys: boolean; counts?: { done: number; total: number } };

describe('useAppIssues', () => {
  const inJune = makeIssue({ key: 'J-1', sprint: '2026-06', status: 'done' });
  const inJuly = makeIssue({ key: 'J-2', sprint: '2026-07' });
  const epic = makeIssue({ key: 'E-1', type: 'epic', sprint: '2026-07' });

  it('gives empty lists while nothing has loaded', () => {
    mount(<Probe />);
    expect(out()).toMatchObject({ issues: [], every: [], all: 0 });
  });
  it('shows every ticket of the space for the "all" filter', () => {
    spaceData = [inJune, inJuly];
    mount(<Probe />);
    expect(out().issues).toEqual(['J-1', 'J-2']);
  });
  it('keeps only the chosen sprint, but always the epics so grouping still works', () => {
    spaceData = [inJune, inJuly, epic];
    mount(<Probe filter="2026-06" />);
    expect(out().issues).toEqual(['J-1', 'E-1']);
  });
  it('uses the space tickets for "every ticket" until all tickets are known, then all of them', () => {
    spaceData = [inJune];
    mount(<Probe />);
    expect(out().every).toEqual(['J-1']);
    cleanup();
    allData = [inJune, inJuly];
    mount(<Probe />);
    expect(out().every).toEqual(['J-1', 'J-2']);
  });
  it('counts done and total per sprint across all tickets, including planned sprints', () => {
    allData = [inJune, makeIssue({ sprint: '2026-06' })];
    mount(<Probe />);
    expect(out().keys).toBe(true);
    expect(out().counts).toEqual({ done: 1, total: 2 });
  });
});
