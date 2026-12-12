import { beforeEach, describe, expect, it, vi } from 'vitest';
import { importWorkspace } from './hostedImport';
import { readSprints } from '../utils/importSprints';
import type { ImportBundle } from '../utils/importWorkspace';
import { appStorage } from '../utils/appStorage';

const api = vi.hoisted(() => ({ createSpaceOnServer: vi.fn(), createTicketOnServer: vi.fn(), updateTicketOnServer: vi.fn(), saveObject: vi.fn(), listSpaces: vi.fn(), listTickets: vi.fn(), listObjects: vi.fn() }));
vi.mock('./workspaceApi', () => api);
vi.mock('../hooks/useAssignees', () => ({ assignablePeople: vi.fn(async () => []) }));
vi.mock('../utils/edition', () => ({ isHosted: () => true }));
const hosted = vi.hoisted(() => ({ importHostedSprints: vi.fn(async () => 2) }));
vi.mock('./hostedSprints', () => ({ SPRINTS_EVENT: 'lira-sprints-changed', refreshHostedSprints: vi.fn(), ...hosted }));

const ok = <T,>(data: T) => ({ ok: true as const, data });
const bundle = (over: Partial<ImportBundle> = {}): ImportBundle => ({ spaces: [], projects: [], roadmaps: [], dashboards: [], ...over });

beforeEach(() => {
  localStorage.clear(); hosted.importHostedSprints.mockClear();
  api.listSpaces.mockResolvedValue(ok([])); api.listTickets.mockResolvedValue(ok([])); api.listObjects.mockResolvedValue(ok([]));
  api.createSpaceOnServer.mockResolvedValue(ok({ id: 9, key: 'AAA' }));
});

describe('importing sprints in the hosted edition', () => {
  it('hands them to the sprint rows and leaves the browser\'s old sprint values alone', async () => {
    const sprints = readSprints({ lira_planned_sprints: ['2026-11', '2026-12'] });
    const r = await importWorkspace('o', bundle({ sprints }));
    expect(hosted.importHostedSprints).toHaveBeenCalledWith(sprints, expect.any(Map));
    expect(r.made.sprints).toBe(2);
    expect(appStorage.get('lira_planned_sprints')).toBeNull();
  });

  it('imports nothing when the file has no sprints (edge case)', async () => {
    expect((await importWorkspace('o', bundle())).made.sprints).toBe(0);
    expect(hosted.importHostedSprints).not.toHaveBeenCalled();
  });
});
