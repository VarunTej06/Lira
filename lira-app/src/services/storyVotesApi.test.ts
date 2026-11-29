import { afterEach, describe, expect, it, vi } from 'vitest';
import { confirmRound, getRoom, getSummary, putVote, roundAction } from './storyVotesApi';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
type Call = [string, RequestInit];
const stub = (reply: () => Response = () => json(200, {})) => {
  const f = vi.fn(async (_url: string, _init?: RequestInit) => reply());
  vi.stubGlobal('fetch', f);
  return () => (f.mock.calls as unknown as Call[]).map(c => [c[1].method, c[0], c[1].body ? JSON.parse(c[1].body as string) : undefined]);
};
afterEach(() => vi.unstubAllGlobals());

describe('story box calls', () => {
  it('go to the box routes with the right method and body, encoding the names', async () => {
    const calls = stub();
    await getRoom('o 1', 'b/2');
    await roundAction('o 1', 'b/2', 5, 'reveal');
    await confirmRound('o 1', 'b/2', 5, 8);
    await putVote('o 1', 'b/2', 5, 3);
    await putVote('o 1', 'b/2', 5, null);
    await getSummary('o 1');
    expect(calls()).toEqual([
      ['GET', '/api/orgs/o%201/objects/storybox/b%2F2/room', undefined],
      ['POST', '/api/orgs/o%201/objects/storybox/b%2F2/rounds/5/reveal', undefined],
      ['POST', '/api/orgs/o%201/objects/storybox/b%2F2/rounds/5/confirm', { points: 8 }],
      ['PUT', '/api/orgs/o%201/objects/storybox/b%2F2/votes/5', { points: 3 }],
      ['PUT', '/api/orgs/o%201/objects/storybox/b%2F2/votes/5', { points: null }],
      ['GET', '/api/orgs/o%201/storybox-summary', undefined],
    ]);
  });

  it('hands back the server data on success', async () => {
    stub(() => json(200, [{ boxId: 'b', sized: 2, points: 5 }]));
    expect(await getSummary('o')).toEqual({ ok: true, data: [{ boxId: 'b', sized: 2, points: 5 }] });
  });

  it('reports a refusal with its message instead of throwing', async () => {
    stub(() => json(403, { error: { message: 'Not allowed' } }));
    expect(await putVote('o', 'b', 1, 2)).toMatchObject({ ok: false, status: 403, message: 'Not allowed' });
  });

  it('reports an unreachable server as a failed result', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await getRoom('o', 'b')).toMatchObject({ ok: false, status: 0 });
  });
});
