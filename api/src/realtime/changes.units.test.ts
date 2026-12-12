import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../config';
import { MetricsService } from '../observability/metrics.service';
import { ChangesService, type Change } from './changes.service';

/** The part that needs no database: who hears a note, and which notes are refused. */
const service = () => new ChangesService({} as never, {} as Config, new MetricsService());
const note = (o: object) => JSON.stringify(o);

describe('passing a change on', () => {
  it('tells the pages of that organisation and no others', () => {
    const s = service();
    const heard: Record<string, Change[]> = { a: [], b: [] };
    s.subscribe('org-a', 'u1', c => heard.a.push(c));
    s.subscribe('org-b', 'u2', c => heard.b.push(c));
    s.dispatch(note({ o: 'org-a', k: 'ticket', s: 4 }));
    expect(heard.a).toEqual([{ kind: 'ticket', spaceId: 4 }]);
    expect(heard.b).toEqual([]);
  });

  it('keeps no one listening once they stop, and counts the open streams of each person', () => {
    const s = service();
    const heard: Change[] = [];
    const stop = s.subscribe('org-a', 'u1', c => heard.push(c));
    const other = s.subscribe('org-a', 'u1', () => undefined);
    expect(s.openFor('u1')).toBe(2);
    expect(s.openFor('u2')).toBe(0);
    stop();
    expect(s.openFor('u1')).toBe(1);
    s.dispatch(note({ o: 'org-a', k: 'space', s: null }));
    expect(heard).toEqual([]);
    other();
    expect(s.openFor('u1')).toBe(0);
  });

  it('passes on notes about stand-up calls, shared settings, invitations and sprints, which are about the whole organisation', () => {
    const s = service();
    const heard: Change[] = [];
    s.subscribe('org-a', 'u1', c => heard.push(c));
    for (const k of ['standup', 'settings', 'invitation', 'sprint']) s.dispatch(note({ o: 'org-a', k, s: null }));
    expect(heard).toEqual([{ kind: 'standup', spaceId: null }, { kind: 'settings', spaceId: null }, { kind: 'invitation', spaceId: null }, { kind: 'sprint', spaceId: null }]);
  });

  it('drops a note that is not the shape it expects, so nothing odd reaches a page', () => {
    const s = service();
    const heard: Change[] = [];
    s.subscribe('org-a', 'u1', c => heard.push(c));
    for (const bad of [undefined, '', 'not json', 'null', '[]', note({ o: 'org-a' }), note({ o: 'org-a', k: 'kv', s: 1 }), note({ o: 'org-a', k: 'Standup', s: null }), note({ o: 'org-a', k: 'toString', s: null }),note({ o: 'org-a', k: 'ticket', s: '4' }),
      note({ o: 'org-a', k: 'ticket', s: 1.5 }), note({ o: 7, k: 'ticket', s: 1 }), note({ k: 'ticket', s: 1 })]) {
      s.dispatch(bad);
    }
    expect(heard).toEqual([]);
    s.dispatch(note({ o: 'org-a', k: 'space', s: null }));
    expect(heard).toEqual([{ kind: 'space', spaceId: null }]);
  });
});

describe('the scan result of a file', () => {
  it('is passed on with the space of its ticket, and several notes go out in one statement', async () => {
    const s = service();
    const heard: Change[] = [];
    s.subscribe('org-a', 'u1', c => heard.push(c));
    s.dispatch(note({ o: 'org-a', k: 'attachment', s: 3 }));
    expect(heard).toEqual([{ kind: 'attachment', spaceId: 3 }]);
    const query = vi.fn(async () => ({ rows: [] }));
    await new ChangesService({ query } as never, {} as Config, new MetricsService()).publishMany([{ orgId: 'o', change: { kind: 'attachment', spaceId: 1 } }, { orgId: 'o', change: { kind: 'attachment', spaceId: 2 } }]);
    expect(query).toHaveBeenCalledTimes(1);
    expect((query.mock.calls[0] as unknown as [string, [string, string[]]])[1][1]).toHaveLength(2);
  });

  it('edge case: publishing nothing sends nothing', async () => {
    const query = vi.fn();
    await new ChangesService({ query } as never, {} as Config, new MetricsService()).publishMany([]);
    expect(query).not.toHaveBeenCalled();
  });
});

describe('when something goes wrong', () => {
  it('refuses to fail a write when the note cannot be sent: it counts the failure and the write goes on', async () => {
    const metrics = new MetricsService();
    const broken = { query: async () => { throw new Error('connection lost'); } };
    const s = new ChangesService(broken as never, {} as Config, metrics);
    await expect(s.publish('org-a', { kind: 'ticket', spaceId: 1 })).resolves.toBeUndefined();
    expect(metrics.render()).toContain('realtime_publish_failed_total');
  });

  it('is not troubled by stopping twice, and hears nothing for an organisation nobody listens to', () => {
    const s = service();
    const heard: Change[] = [];
    const stop = s.subscribe('org-a', 'u1', c => heard.push(c));
    stop();
    expect(() => stop()).not.toThrow();
    expect(s.openFor('u1')).toBe(0);
    s.dispatch(note({ o: 'org-zzz', k: 'ticket', s: 1 }));
    expect(heard).toEqual([]);
  });
});
