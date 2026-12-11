import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStandup, deleteMyEntry, deleteStandup, entryChanges, entryHistory, listEntries, saveMyEntry, isMeetingLink, listStandups, standupAudience, updateStandup } from './standupsApi';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
afterEach(() => vi.unstubAllGlobals());

describe('meeting links', () => {
  it('are Google Meet and Microsoft Teams addresses over HTTPS, and nothing else', () => {
    for (const ok of ['https://meet.google.com/abc-defg-hij', 'https://teams.microsoft.com/l/meetup-join/x', 'https://teams.live.com/meet/1']) expect(isMeetingLink(ok), ok).toBe(true);
    for (const bad of ['http://meet.google.com/x', 'https://meet.google.com.evil.example/x', 'https://evil.example/meet.google.com', 'https://u:p@meet.google.com/x', 'javascript:alert(1)', 'meet.google.com', '']) expect(isMeetingLink(bad), bad).toBe(false);
  });
});

describe('stand-up calls', () => {
  it('go to the organisation\'s own routes with the right method and body', async () => {
    const f = vi.fn(async (_url: string, _init?: RequestInit) => json(200, []));
    vi.stubGlobal('fetch', f);
    const input = { title: 'Daily', startsAt: '2026-11-23T04:30:00.000Z', durationMinutes: 15, timeZone: 'Asia/Kolkata', link: 'https://meet.google.com/a', invitees: [{ type: 'team' as const, id: 't1' }] };
    await listStandups('o 1');
    await standupAudience('o 1');
    await createStandup('o 1', input);
    await updateStandup('o 1', 's1', { title: 'New' });
    await deleteStandup('o 1', 's1');
    const calls = (f.mock.calls as unknown as [string, RequestInit][]).map(c => [c[1].method, c[0], c[1].body ? JSON.parse(c[1].body as string) : undefined]);
    expect(calls).toEqual([
      ['GET', '/api/orgs/o%201/standups', undefined], ['GET', '/api/orgs/o%201/standups/audience', undefined], ['POST', '/api/orgs/o%201/standups', input],
      ['PATCH', '/api/orgs/o%201/standups/s1', { title: 'New' }], ['DELETE', '/api/orgs/o%201/standups/s1', undefined],
    ]);
  });

  it('give back the server\'s reason when it refuses', async () => {
    vi.stubGlobal('fetch', async () => json(400, { error: { message: 'Some fields need attention.', fields: { link: 'Use a Google Meet or Microsoft Teams link, starting with https://.' } } }));
    expect(await createStandup('o', { title: 'x', startsAt: '', durationMinutes: 5, timeZone: 'UTC', link: 'https://evil.example', invitees: [] })).toMatchObject({ ok: false, status: 400, fields: { link: expect.stringContaining('Meet') } });
  });
});

describe('Google connection calls', () => {
  it('ask for the status, start the sign-in with a POST, and disconnect with a DELETE, on the organisation\'s own routes', async () => {
    const f = vi.fn(async (_url: string, _init?: RequestInit) => json(200, {}));
    vi.stubGlobal('fetch', f);
    const { googleStatus, startGoogleConnect, disconnectGoogle } = await import('./standupsApi');
    await googleStatus('o 1'); await startGoogleConnect('o 1'); await disconnectGoogle('o 1');
    expect((f.mock.calls as unknown as [string, RequestInit][]).map(c => [c[1].method, c[0]])).toEqual([
      ['GET', '/api/orgs/o%201/google'], ['POST', '/api/orgs/o%201/google/connect'], ['DELETE', '/api/orgs/o%201/google'],
    ]);
  });
});

describe('stand-up note calls', () => {
  it('use the entries routes with the scope in the query or body, and leave the scope id out for the organisation', async () => {
    const f = vi.fn(async (_url: string, _init?: RequestInit) => json(200, {}));
    vi.stubGlobal('fetch', f);
    const space = { scopeType: 'space' as const, scopeId: 'space:6' };
    const org = { scopeType: 'org' as const, scopeId: '' };
    const text = { done: 'a', doing: 'b', blockers: '' };
    await listEntries('o 1', space, '2026-12-04');
    await listEntries('o 1', org, '2026-12-04');
    await entryHistory('o1', space, { from: '2026-12-01', to: '2026-12-04', userId: 'u1', limit: 20 });
    await saveMyEntry('o1', space, '2026-12-04', text);
    await saveMyEntry('o1', org, '2026-12-04', text, 3);
    await deleteMyEntry('o1', space, '2026-12-04', 3);
    await entryChanges('o1', space, '2026-12-04');
    const calls = (f.mock.calls as unknown as [string, RequestInit][]).map(c => [c[1].method, c[0], c[1].body ? JSON.parse(c[1].body as string) : undefined]);
    expect(calls).toEqual([
      ['GET', '/api/orgs/o%201/standup-entries?scopeType=space&scopeId=space%3A6&day=2026-12-04', undefined],
      ['GET', '/api/orgs/o%201/standup-entries?scopeType=org&day=2026-12-04', undefined],
      ['GET', '/api/orgs/o1/standup-entries/history?scopeType=space&scopeId=space%3A6&from=2026-12-01&to=2026-12-04&userId=u1&limit=20', undefined],
      ['PUT', '/api/orgs/o1/standup-entries/mine', { scopeType: 'space', scopeId: 'space:6', day: '2026-12-04', ...text }],
      ['PUT', '/api/orgs/o1/standup-entries/mine', { scopeType: 'org', day: '2026-12-04', ...text, version: 3 }],
      ['DELETE', '/api/orgs/o1/standup-entries/mine', { scopeType: 'space', scopeId: 'space:6', day: '2026-12-04', version: 3 }],
      ['GET', '/api/orgs/o1/standup-entries/changes?scopeType=space&scopeId=space%3A6&day=2026-12-04', undefined],
    ]);
  });

  it('give back a 409 for a stale version and an unreachable server as a failed result', async () => {
    vi.stubGlobal('fetch', async () => json(409, { error: { message: 'Changed elsewhere.' } }));
    expect(await saveMyEntry('o', { scopeType: 'org', scopeId: '' }, '2026-12-04', { done: 'x', doing: '', blockers: '' }, 1)).toMatchObject({ ok: false, status: 409 });
    vi.stubGlobal('fetch', async () => { throw new Error('offline'); });
    expect(await listEntries('o', { scopeType: 'org', scopeId: '' }, '2026-12-04')).toMatchObject({ ok: false, status: 0 });
  });
});
