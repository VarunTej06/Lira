import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIVE_EVENT, noteOf, startHostedLive, stopHostedLive } from './hostedLive';

const refresh = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('./hostedRefresh', () => ({ refreshFromServer: refresh }));
const collections = vi.hoisted(() => vi.fn(async () => undefined));
const sharedKv = vi.hoisted(() => vi.fn(async () => undefined));
const sprints = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('./hostedSprints', () => ({ refreshHostedSprints: sprints }));
vi.mock('./kvMirror', () => ({ refreshCollections: collections, refreshSharedKv: sharedKv }));

/** The kinds the screens were told about through the window event, in order. */
function announced(): { kinds: unknown[]; stop: () => void } {
  const kinds: unknown[] = [];
  const hear = (e: Event) => { if (e instanceof CustomEvent) kinds.push(e.detail); };
  window.addEventListener(LIVE_EVENT, hear);
  return { kinds, stop: () => window.removeEventListener(LIVE_EVENT, hear) };
}

class FakeSource {
  static all: FakeSource[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  onopen: (() => void) | null = null;
  closed = false;
  url: string;
  constructor(url: string) { this.url = url; FakeSource.all.push(this); }
  close() { this.closed = true; }
  say(data: unknown) { this.onmessage?.({ data }); }
}

beforeEach(() => { vi.useFakeTimers(); refresh.mockClear(); collections.mockClear(); sharedKv.mockClear(); sprints.mockClear(); FakeSource.all = []; vi.stubGlobal('EventSource', FakeSource); });
afterEach(() => { stopHostedLive(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const note = (kind: string, spaceId: number | null) => JSON.stringify({ kind, spaceId });

describe('reading a note', () => {
  it('gives what a note is about, the space or null for everything', () => {
    expect(noteOf(note('ticket', 4))).toEqual({ kind: 'ticket', spaceId: 4 });
    expect(noteOf(note('space', null))).toEqual({ kind: 'space', spaceId: null });
    expect(noteOf(note('object', null))).toEqual({ kind: 'object', spaceId: null });
    for (const kind of ['standup', 'settings', 'invitation', 'attachment', 'sprint']) expect(noteOf(note(kind, null))).toEqual({ kind, spaceId: null });
  });

  it('ignores anything that is not a note', () => {
    for (const bad of [undefined, 5, '', 'nope', 'null', note('kv', 1), note('toString', null), note('Standup', null), JSON.stringify({ kind: 'ticket', spaceId: '4' }), JSON.stringify({ kind: 'ticket', spaceId: 1.5 }), JSON.stringify({ kind: 'ticket' })]) {
      expect(noteOf(bad), String(bad)).toBeUndefined();
    }
  });
});

describe('the live stream', () => {
  it('reads the sprints again, once, after a burst of sprint notes, and not the tickets', async () => {
    startHostedLive('o');
    const s = FakeSource.all[0];
    s.say(note('sprint', null)); s.say(note('sprint', null));
    await vi.advanceTimersByTimeAsync(300);
    expect(sprints).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('refreshes the sprints too after a break (edge case)', async () => {
    startHostedLive('o');
    const s = FakeSource.all[0];
    s.onerror?.();
    s.onopen?.();
    await vi.advanceTimersByTimeAsync(300);
    expect(sprints).toHaveBeenCalledTimes(1);
  });

  it('opens one stream for the organisation, however often it is asked', () => {
    startHostedLive('org 1');
    startHostedLive('org 1');
    expect(FakeSource.all).toHaveLength(1);
    expect(FakeSource.all[0].url).toBe('/api/orgs/org%201/events');
  });

  it('refreshes the one space a burst of notes is about, once', async () => {
    startHostedLive('o');
    const s = FakeSource.all[0];
    s.say(note('ticket', 4)); s.say(note('ticket', 4)); s.say(note('ticket', 4));
    expect(refresh).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith(4);
  });

  it('refreshes everything once when the notes are about several spaces or about everything', async () => {
    startHostedLive('o');
    const s = FakeSource.all[0];
    s.say(note('ticket', 4)); s.say(note('ticket', 5));
    await vi.advanceTimersByTimeAsync(300);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenLastCalledWith(null);
    s.say(note('space', null));
    await vi.advanceTimersByTimeAsync(300);
    expect(refresh).toHaveBeenLastCalledWith(null);
  });

  it('ignores a note that is not one, and refreshes everything after a break once the stream is back', async () => {
    startHostedLive('o');
    const s = FakeSource.all[0];
    s.say('junk');
    await vi.advanceTimersByTimeAsync(300);
    expect(refresh).not.toHaveBeenCalled();
    s.onopen?.();
    await vi.advanceTimersByTimeAsync(300);
    expect(refresh).not.toHaveBeenCalled(); // the first opening is not a return
    s.onerror?.();
    s.onopen?.();
    await vi.advanceTimersByTimeAsync(300);
    expect(refresh).toHaveBeenCalledWith(null);
  });

  it('closes the stream and drops what was waiting when stopped, and can be started again', async () => {
    startHostedLive('o');
    const s = FakeSource.all[0];
    s.say(note('ticket', 4));
    stopHostedLive();
    await vi.advanceTimersByTimeAsync(300);
    expect(s.closed).toBe(true);
    expect(refresh).not.toHaveBeenCalled();
    startHostedLive('o');
    expect(FakeSource.all).toHaveLength(2);
  });

  it('reads the projects, roadmaps, dashboards, storyboards and story boxes again when one changed, once for a burst, and not the tickets', async () => {
    startHostedLive('o');
    const s = FakeSource.all[0];
    s.say(note('object', null)); s.say(note('object', null)); s.say(note('object', null));
    await vi.advanceTimersByTimeAsync(300);
    expect(collections).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('does both when a burst has tickets and objects, and reads everything after a break', async () => {
    startHostedLive('o');
    const s = FakeSource.all[0];
    s.say(note('ticket', 4)); s.say(note('object', null));
    await vi.advanceTimersByTimeAsync(300);
    expect(refresh).toHaveBeenCalledWith(4);
    expect(collections).toHaveBeenCalledTimes(1);
    s.onerror?.(); s.onopen?.();
    await vi.advanceTimersByTimeAsync(300);
    expect(refresh).toHaveBeenLastCalledWith(null);
    expect(collections).toHaveBeenCalledTimes(2);
  });

  it('reads the shared settings again when they changed, once for a burst, and touches nothing else', async () => {
    startHostedLive('o');
    const s = FakeSource.all[0];
    const told = announced();
    s.say(note('settings', null)); s.say(note('settings', null));
    await vi.advanceTimersByTimeAsync(300);
    told.stop();
    expect(sharedKv).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
    expect(collections).not.toHaveBeenCalled();
    expect(told.kinds).toEqual([]);
  });

  it('tells the screens once that stand-up calls or invitations changed, so the ones that list them load again', async () => {
    startHostedLive('o');
    const s = FakeSource.all[0];
    const told = announced();
    s.say(note('standup', null)); s.say(note('standup', null)); s.say(note('invitation', null));
    await vi.advanceTimersByTimeAsync(300);
    told.stop();
    expect(told.kinds.sort()).toEqual(['invitation', 'standup']);
    expect(refresh).not.toHaveBeenCalled();
    expect(sharedKv).not.toHaveBeenCalled();
  });

  it('after a break reads everything again, including the shared settings, calls and invitations', async () => {
    startHostedLive('o');
    const s = FakeSource.all[0];
    const told = announced();
    s.onerror?.(); s.onopen?.();
    await vi.advanceTimersByTimeAsync(300);
    told.stop();
    expect(refresh).toHaveBeenCalledWith(null);
    expect(collections).toHaveBeenCalledTimes(1);
    expect(sharedKv).toHaveBeenCalledTimes(1);
    expect(told.kinds.sort()).toEqual(['attachment', 'invitation', 'standup']);
  });

  it('tells the screens once that the malware check of a file ended, and does not read the tickets again for it', async () => {
    startHostedLive('o');
    const told = announced();
    FakeSource.all[0].say(note('attachment', 4)); FakeSource.all[0].say(note('attachment', 4));
    await vi.advanceTimersByTimeAsync(300);
    told.stop();
    expect(told.kinds).toEqual(['attachment']);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('keeps listening when reading the shared settings again fails', async () => {
    sharedKv.mockRejectedValueOnce(new Error('offline'));
    startHostedLive('o');
    const s = FakeSource.all[0];
    s.say(note('settings', null));
    await vi.advanceTimersByTimeAsync(300);
    s.say(note('settings', null));
    await vi.advanceTimersByTimeAsync(300);
    expect(sharedKv).toHaveBeenCalledTimes(2);
  });

  it('does nothing in a browser that has no event streams', () => {
    vi.stubGlobal('EventSource', undefined);
    expect(() => startHostedLive('o')).not.toThrow();
    expect(FakeSource.all).toHaveLength(0);
  });
});
