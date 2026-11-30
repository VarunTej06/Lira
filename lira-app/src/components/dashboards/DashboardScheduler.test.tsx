import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';

const mocks = vi.hoisted(() => ({
  save: vi.fn(async (_name: string, _markdown: string) => ({ ok: true, file: 'f.md' }) as { ok: boolean; file?: string }),
  saved: vi.fn(),
}));
vi.mock('../common/savedToastStore', () => ({ notifySaved: mocks.saved }));
vi.mock('../../utils/dashboards/snapshot', async orig => ({ ...(await orig<typeof import('../../utils/dashboards/snapshot')>()), saveSnapshotFile: mocks.save }));

import { DashboardScheduler } from './DashboardScheduler';
import { addDashboard, buildDashboard, readDashboards } from '../../utils/dashboards/store';
import { DEFAULT_FILTERS } from '../../utils/dashboards/types';
import { makeIssue, makeSpace } from '../../test/factories';
import { cleanup, mount } from '../../test/render';

// Tuesday 10 Nov 2026, 10:00. A schedule for Monday 09:00 has passed.
const NOW = new Date(2026, 10, 10, 10, 0, 0);
const spaces = [makeSpace({ id: 1 })];
const issues = [makeIssue({ spaceId: 1 })];

const seed = (snapshot: Record<string, unknown> | undefined, name = 'Weekly') =>
  addDashboard({ ...buildDashboard({ name, scenario: 'custom', filters: DEFAULT_FILTERS, entryIds: ['stat-open'] }), snapshot: snapshot as never });
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  localStorage.clear();
  mocks.save.mockClear();
  mocks.saved.mockClear();
  mocks.save.mockResolvedValue({ ok: true, file: 'f.md' });
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('DashboardScheduler', () => {
  it('takes a due snapshot after start-up, records it and says so', async () => {
    seed({ enabled: true, day: 1, hour: 9 });
    mount(<DashboardScheduler issues={issues} spaces={spaces} />);
    await tick(4100);
    expect(mocks.save).toHaveBeenCalledTimes(1);
    expect(mocks.save.mock.calls[0][0]).toBe('weekly-2026-11-10.md');
    expect(readDashboards()[0].snapshot?.lastRun).toBeTruthy();
    expect(mocks.saved).toHaveBeenCalledWith('Weekly snapshot saved: Weekly');
  });

  it('edge case: does nothing before the tickets have loaded', async () => {
    seed({ enabled: true, day: 1, hour: 9 });
    mount(<DashboardScheduler issues={[]} spaces={spaces} />);
    await tick(4100);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('skips a dashboard whose schedule is off or already ran since the last moment', async () => {
    seed({ enabled: false, day: 1, hour: 9 }, 'Off');
    seed({ enabled: true, day: 1, hour: 9, lastRun: new Date(2026, 10, 9, 9, 30).toISOString() }, 'Done');
    seed(undefined, 'None');
    mount(<DashboardScheduler issues={issues} spaces={spaces} />);
    await tick(4100);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('error: does not record a snapshot that could not be saved, and tries again a minute later', async () => {
    mocks.save.mockResolvedValue({ ok: false });
    seed({ enabled: true, day: 1, hour: 9 });
    mount(<DashboardScheduler issues={issues} spaces={spaces} />);
    await tick(4100);
    expect(readDashboards()[0].snapshot?.lastRun).toBeUndefined();
    expect(mocks.saved).not.toHaveBeenCalled();
    await tick(60_000);
    expect(mocks.save).toHaveBeenCalledTimes(2);
  });

  it('error: a save that throws is reported, not recorded, and tried again a minute later', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    mocks.save.mockRejectedValue(new Error('disk full'));
    seed({ enabled: true, day: 1, hour: 9 });
    mount(<DashboardScheduler issues={issues} spaces={spaces} />);
    await tick(4100);
    expect(quiet).toHaveBeenCalled();
    expect(readDashboards()[0].snapshot?.lastRun).toBeUndefined();
    await tick(60_000);
    expect(mocks.save).toHaveBeenCalledTimes(2);
    expect(unhandled).not.toHaveBeenCalled();
    process.off('unhandledRejection', unhandled);
    quiet.mockRestore();
  });

  it('stops checking when it is closed', async () => {
    seed({ enabled: true, day: 1, hour: 9 });
    mount(<DashboardScheduler issues={issues} spaces={spaces} />);
    cleanup();
    await tick(70_000);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
