import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db/db';
import { makeIssue, makeSpace } from '../test/factories';
import type { RoadmapItem } from '../utils/roadmapUtils';
import { must } from '../utils/must';
import { prepareItemSave } from '../components/roadmap/saveItemFlow';
import { createEpicForItem, syncEpicFromItem } from './roadmapEpics';

const edition = vi.hoisted(() => ({ hosted: true }));
vi.mock('../utils/edition', async importOriginal => ({ ...(await importOriginal<typeof import('../utils/edition')>()), isHosted: () => edition.hosted }));
const api = vi.hoisted(() => ({ createIssue: vi.fn<(issue: { status: string }) => Promise<number>>(async () => 1), getNextIssueKey: vi.fn(async () => 'LIRA-1') }));
vi.mock('../hooks/useIssues', () => api);
vi.mock('./localDiskSync', () => ({ triggerDiskSync: () => undefined }));

const item = (status: RoadmapItem['status']) => ({ id: 'i1', title: 'Ship it', status, start: '2026-12-01', end: '2026-12-10', children: [] }) as unknown as RoadmapItem;
const statusSent = () => api.createIssue.mock.calls[0][0].status;

beforeEach(() => { edition.hosted = true; api.createIssue.mockClear(); });

describe('the epic of a roadmap item in the hosted edition', () => {
  it('starts in To Do, not Done, when the person only edits the space (the server would refuse Done)', async () => {
    await createEpicForItem(item('done'), makeSpace({ id: 6, key: 'LIRA', myLevel: 'edit' }), 'Plan');
    expect(statusSent()).toBe('todo');
  });

  it('keeps the item status when the person manages the space', async () => {
    await createEpicForItem(item('done'), makeSpace({ id: 6, key: 'LIRA', myLevel: 'manage' }), 'Plan');
    expect(statusSent()).toBe('done');
  });
});

describe('moving the epic with its roadmap item in the hosted edition', () => {
  const seed = async (myLevel: 'edit' | 'manage') => {
    await db.issues.clear(); await db.spaces.clear();
    await db.spaces.add(makeSpace({ id: 6, key: 'LIRA', myLevel }));
    await db.issues.add(makeIssue({ id: 40, spaceId: 6, key: 'LIRA-40', type: 'epic', status: 'backlog' }));
  };
  const linked = { ...item('done'), epicKey: 'LIRA-40' } as RoadmapItem;

  it('edge case: leaves the epic status alone and says so when the move would jump and the person only edits the space', async () => {
    await seed('edit');
    expect(await syncEpicFromItem(linked, { status: true })).toBe(true);
    expect(must(await db.issues.get(40)).status).toBe('backlog');
    expect(must(await db.issues.get(40)).title).toBe('Ship it');
    const saved = await prepareItemSave(linked, { epicMode: 'existing', existingKey: 'LIRA-40', statusChanged: true } as Parameters<typeof prepareItemSave>[1], { name: 'Plan' } as Parameters<typeof prepareItemSave>[2], undefined);
    expect(saved.notice?.text).toContain('Someone who manages this space must move it');
  });

  it('moves the epic when the person manages the space', async () => {
    await seed('manage');
    expect(await syncEpicFromItem(linked, { status: true })).toBe(false);
    expect(must(await db.issues.get(40)).status).toBe('done');
  });
});
