import { afterEach, describe, expect, it, vi } from 'vitest';
import { must } from '../utils/must';
import { confirmVivaPreview, sendVivaMessage, undoVivaChange } from './vivaServer';

const nav = vi.hoisted(() => ({ goTo: vi.fn() }));
vi.mock('../utils/navigate', () => nav);

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const stub = (reply: () => Response) => { const f = vi.fn(async (_url: string, _init?: RequestInit) => reply()); vi.stubGlobal('fetch', f); return f; };
afterEach(() => { vi.unstubAllGlobals(); nav.goTo.mockReset(); });

const preview = { id: 'p1', summary: ['Move PROJ-1 to Done'], changes: [{ kind: 'set_status' }], dropped: [], expiresAt: '2026-12-12T10:10:00.000Z' };
const applied = { previewId: 'p1', applied: { changes: [], created: [{ id: 2, key: 'PROJ-2' }], updated: [{ id: 1, key: 'PROJ-1', version: 4 }] }, undoId: 'u1', undoUntil: '2026-12-13T10:00:00.000Z' };

describe('sendVivaMessage', () => {
  it('posts the message with the app header and returns a reply with its preview', async () => {
    const f = stub(() => json(200, { reply: 'Ok', preview }));
    const res = await sendVivaMessage('org 1', 'move PROJ-1 to Done', 7);
    expect(f.mock.calls[0][0]).toBe('/api/orgs/org%201/ai/message');
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ message: 'move PROJ-1 to Done', spaceId: 7 });
    expect((must(f.mock.calls[0][1]).headers as Record<string, string>)['X-Requested-With']).toBe('liraspaces');
    expect(res).toMatchObject({ ok: true, data: { reply: 'Ok', preview: { id: 'p1', summary: ['Move PROJ-1 to Done'] } } });
  });

  it('leaves the space out when none is given and accepts a plain reply, dropped list and notice', async () => {
    const f = stub(() => json(200, { reply: 'Hi', dropped: [{ index: 0, reason: 'read_only' }], notice: { code: 'ai_too_many_previews', message: 'Too many' } }));
    const res = await sendVivaMessage('o', 'hello');
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ message: 'hello' });
    expect(res).toMatchObject({ ok: true, data: { reply: 'Hi', dropped: [{ index: 0, reason: 'read_only' }], notice: { code: 'ai_too_many_previews' } } });
  });

  it('maps every error code to its sentence and keeps the status', async () => {
    const cases: [number, string, RegExp][] = [
      [403, 'ai_off', /turned off/], [403, 'ai_writes_off', /cannot make changes/], [429, 'ai_rate_limited', /Try again in a while/],
      [429, 'ai_budget_reached', /allowance/], [502, 'ai_unavailable', /could not be reached/], [422, 'ai_preview_invalid', /usable proposal/],
    ];
    for (const [status, code, text] of cases) {
      stub(() => json(status, { error: { code, message: 'server words' } }));
      const res = await sendVivaMessage('o', 'x');
      expect(res, code).toMatchObject({ ok: false, code, status });
      expect(res.ok ? '' : res.message, code).toMatch(text);
    }
  });

  it('reports a network failure without throwing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    expect(await sendVivaMessage('o', 'x')).toMatchObject({ ok: false, code: 'network', status: 0, message: expect.stringContaining('Could not reach the server') });
  });

  it('refuses an answer that is malformed instead of trusting it', async () => {
    for (const body of [{ nope: 1 }, { reply: 5 }, { reply: 'x', preview: { id: 'p', summary: 'not a list', changes: [], expiresAt: 'soon' } }]) {
      stub(() => json(200, body));
      expect(await sendVivaMessage('o', 'x')).toMatchObject({ ok: false, code: 'other', message: expect.stringContaining('could not read') });
    }
  });

  it('uses the server message for a code it does not know, and a generic one when there is none', async () => {
    stub(() => json(400, { error: { code: 'weird', message: 'Message too long' } }));
    expect(await sendVivaMessage('o', 'x')).toMatchObject({ ok: false, code: 'other', message: 'Message too long' });
    stub(() => new Response('<html>', { status: 500 }));
    expect(await sendVivaMessage('o', 'x')).toMatchObject({ ok: false, code: 'other', status: 500, message: expect.stringContaining('Something went wrong') });
  });

  it('sends the person to log in when the session ended', async () => {
    stub(() => json(401, { error: { code: 'unauthorised', message: 'No' } }));
    await sendVivaMessage('o', 'x');
    expect(nav.goTo).toHaveBeenCalledWith('/login?ended=1');
  });
});

describe('confirmVivaPreview', () => {
  it('posts the preview id and returns what was created and updated with the undo', async () => {
    const f = stub(() => json(200, applied));
    const res = await confirmVivaPreview('o', 'p1');
    expect(f.mock.calls[0][0]).toBe('/api/orgs/o/ai/confirm');
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ previewId: 'p1' });
    expect(res).toMatchObject({ ok: true, data: { undoId: 'u1', applied: { created: [{ key: 'PROJ-2' }], updated: [{ key: 'PROJ-1', version: 4 }] } } });
  });

  it('maps the preview refusals', async () => {
    const cases: [number, string, RegExp][] = [[410, 'ai_preview_expired', /ran out of time/], [409, 'ai_preview_conflict', /changed since/], [409, 'ai_preview_used', /already applied/], [404, 'not_found', /could not find/], [400, 'status_step', /one step at a time/]];
    for (const [status, code, text] of cases) {
      stub(() => json(status, { error: { code, message: 'x' } }));
      const res = await confirmVivaPreview('o', 'p1');
      expect(res.ok ? '' : res.message, code).toMatch(text);
    }
  });

  it('refuses a confirm answer without an undo id', async () => {
    stub(() => json(200, { ...applied, undoId: undefined }));
    expect(await confirmVivaPreview('o', 'p1')).toMatchObject({ ok: false, code: 'other' });
  });
});

describe('undoVivaChange', () => {
  it('posts the undo id and returns what was restored and removed', async () => {
    const f = stub(() => json(200, { undoId: 'u1', restored: [{ id: 1, key: 'PROJ-1', version: 5 }], removed: [{ id: 2, key: 'PROJ-2' }] }));
    const res = await undoVivaChange('o', 'u1');
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ undoId: 'u1' });
    expect(res).toMatchObject({ ok: true, data: { restored: [{ key: 'PROJ-1' }], removed: [{ key: 'PROJ-2' }] } });
  });

  it('maps the undo refusals', async () => {
    const cases: [number, string, RegExp][] = [[410, 'ai_undo_expired', /too late/], [409, 'ai_undo_used', /already undone/], [409, 'ai_undo_conflict', /overwrite/], [400, 'status_step', /one step at a time/]];
    for (const [status, code, text] of cases) {
      stub(() => json(status, { error: { code, message: 'x' } }));
      const res = await undoVivaChange('o', 'u1');
      expect(res.ok ? '' : res.message, code).toMatch(text);
    }
  });
});
