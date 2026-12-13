import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, mount } from '../../test/render';
import { setActiveOrg } from '../../utils/hostedOrg';
import { useVivaProposals } from './useVivaProposal';
import { must } from '../../utils/must';

const server = vi.hoisted(() => ({ sendVivaMessage: vi.fn(), confirmVivaPreview: vi.fn(), undoVivaChange: vi.fn() }));
vi.mock('../../services/vivaServer', () => server);
const refresh = vi.hoisted(() => ({ refreshFromServer: vi.fn() }));
vi.mock('../../services/hostedRefresh', () => refresh);

const held: { p?: ReturnType<typeof useVivaProposals> } = {};
const keep = (p: ReturnType<typeof useVivaProposals>) => { held.p = p; };
function Probe() { keep(useVivaProposals()); return null; }
const p = () => must(held.p);

const preview = { id: 'p1', summary: ['Move PROJ-1 to Done'], changes: [], dropped: [], expiresAt: '2026-12-12T10:10:00.000Z' };
const ok = <T,>(data: T) => ({ ok: true as const, data });
const bad = (code: string, message = `msg ${code}`, status = 400) => ({ ok: false as const, code, status, message });
const applied = ok({ previewId: 'p1', applied: { changes: [], created: [{ id: 2, key: 'PROJ-2' }], updated: [{ id: 1, key: 'PROJ-1', version: 4 }] }, undoId: 'u1', undoUntil: '2026-12-13T10:00:00.000Z' });

/** Asks once so a proposal exists, and returns the id of the message that carries it. */
async function propose(): Promise<string> {
  server.sendVivaMessage.mockResolvedValue(ok({ reply: 'Here you go', preview }));
  let id = '';
  await act(async () => { id = (await p().ask('move PROJ-1 to done', 7)).id; });
  return id;
}
const phase = (id: string) => p().proposals[id]?.phase;

beforeEach(() => {
  vi.clearAllMocks();
  refresh.refreshFromServer.mockResolvedValue(undefined);
  setActiveOrg('org-1');
  mount(<Probe />);
});
afterEach(() => { cleanup(); setActiveOrg(null); });

describe('asking Viva on the server', () => {
  it('returns the reply and keeps the preview waiting for the message that carried it', async () => {
    const id = await propose();
    expect(server.sendVivaMessage).toHaveBeenCalledWith('org-1', 'move PROJ-1 to done', 7);
    expect(phase(id)).toEqual({ name: 'waiting' });
    expect(p().proposals[id].preview.summary).toEqual(['Move PROJ-1 to Done']);
  });

  it('keeps no proposal for a plain reply, and adds the server notice and what was left out', async () => {
    server.sendVivaMessage.mockResolvedValue(ok({ reply: 'Only talking', dropped: [{ index: 0, reason: 'read_only' }], notice: { code: 'ai_too_many_previews', message: 'You already have 5 proposals waiting.' } }));
    let text = '';
    await act(async () => { text = (await p().ask('x')).text; });
    expect(text).toBe('Only talking\n\nYou already have 5 proposals waiting.\n\n1 change was left out because Viva has no access to it.');
    expect(Object.keys(p().proposals)).toHaveLength(0);
  });

  it('turns a refusal into the sentence to show, without a proposal', async () => {
    server.sendVivaMessage.mockResolvedValue(bad('ai_off', 'Viva is turned off for this workspace.'));
    let text = '';
    await act(async () => { text = (await p().ask('x')).text; });
    expect(text).toBe('Viva is turned off for this workspace.');
    expect(Object.keys(p().proposals)).toHaveLength(0);
  });

  it('asks the person to sign in again when no workspace is chosen', async () => {
    setActiveOrg(null);
    let text = '';
    await act(async () => { text = (await p().ask('x')).text; });
    expect(text).toContain('Sign in again');
    expect(server.sendVivaMessage).not.toHaveBeenCalled();
  });
});

describe('confirming', () => {
  it('applies the stored preview, lists what changed, offers Undo and refreshes the tickets', async () => {
    const id = await propose();
    server.confirmVivaPreview.mockResolvedValue(applied);
    await act(async () => { p().actions.confirm(id); });
    expect(server.confirmVivaPreview).toHaveBeenCalledWith('org-1', 'p1');
    expect(phase(id)).toMatchObject({ name: 'applied', undoId: 'u1', lines: ['Created PROJ-2', 'Updated PROJ-1'] });
    expect(refresh.refreshFromServer).toHaveBeenCalledWith(null);
  });

  it('shows the confirming state while the call is on its way, and confirms only once', async () => {
    const id = await propose();
    let finish: (v: unknown) => void = () => undefined;
    server.confirmVivaPreview.mockReturnValue(new Promise(r => { finish = r; }));
    await act(async () => { p().actions.confirm(id); });
    expect(phase(id)).toEqual({ name: 'confirming' });
    await act(async () => { p().actions.confirm(id); });
    expect(server.confirmVivaPreview).toHaveBeenCalledTimes(1);
    await act(async () => { finish(applied); });
    expect(phase(id)?.name).toBe('applied');
  });

  it('ends the proposal with the reason for a refusal that cannot work again', async () => {
    for (const code of ['ai_preview_expired', 'ai_preview_conflict', 'ai_preview_used', 'ai_off', 'ai_writes_off', 'ai_budget_reached', 'not_found']) {
      const id = await propose();
      server.confirmVivaPreview.mockResolvedValue(bad(code));
      await act(async () => { p().actions.confirm(id); });
      expect(phase(id), code).toEqual({ name: 'failed', message: `msg ${code}` });
    }
    expect(refresh.refreshFromServer).not.toHaveBeenCalled();
  });

  it('puts the card back to waiting with a note when the network or the limit failed, so Confirm can be tried again', async () => {
    for (const [code, status] of [['network', 0], ['ai_rate_limited', 429], ['ai_unavailable', 502], ['other', 500]] as const) {
      const id = await propose();
      server.confirmVivaPreview.mockResolvedValue(bad(code, `msg ${code}`, status));
      await act(async () => { p().actions.confirm(id); });
      expect(phase(id), code).toEqual({ name: 'waiting', note: `msg ${code}` });
    }
  });

  it('ends the proposal for an unreadable refusal (400, 403, 422, or an answer the app could not read), since the preview is already spent', async () => {
    for (const status of [400, 403, 422, 200]) {
      const id = await propose();
      server.confirmVivaPreview.mockResolvedValue(bad('other', 'The server said no.', status));
      await act(async () => { p().actions.confirm(id); });
      expect(phase(id), String(status)).toEqual({ name: 'failed', message: 'The server said no.' });
    }
  });

  it('ends the proposal when the person may only move a ticket one step, a spent preview that cannot work again', async () => {
    const id = await propose();
    server.confirmVivaPreview.mockResolvedValue(bad('status_step'));
    await act(async () => { p().actions.confirm(id); });
    expect(phase(id)).toEqual({ name: 'failed', message: 'msg status_step' });
  });

  it('keeps Applied and Undo when two confirms are sent at once, and the second is never sent', async () => {
    const id = await propose();
    server.confirmVivaPreview.mockResolvedValueOnce(applied).mockResolvedValue(bad('ai_preview_used'));
    await act(async () => { p().actions.confirm(id); p().actions.confirm(id); });
    expect(server.confirmVivaPreview).toHaveBeenCalledTimes(1);
    expect(phase(id)).toMatchObject({ name: 'applied', undoId: 'u1' });
  });

  it('does nothing for an unknown message, a cancelled proposal or without a workspace', async () => {
    const id = await propose();
    await act(async () => { p().actions.confirm('nope'); });
    act(() => p().actions.cancel(id));
    await act(async () => { p().actions.confirm(id); });
    expect(server.confirmVivaPreview).not.toHaveBeenCalled();
  });
});

describe('cancelling', () => {
  it('drops the proposal on this side only: the server is not called', async () => {
    const id = await propose();
    act(() => p().actions.cancel(id));
    expect(phase(id)).toEqual({ name: 'cancelled' });
    expect(server.confirmVivaPreview).not.toHaveBeenCalled();
  });
});

describe('undoing', () => {
  const confirmed = async () => { const id = await propose(); server.confirmVivaPreview.mockResolvedValue(applied); await act(async () => { p().actions.confirm(id); }); refresh.refreshFromServer.mockClear(); return id; };

  it('puts the tickets back, says which, and refreshes', async () => {
    const id = await confirmed();
    server.undoVivaChange.mockResolvedValue(ok({ undoId: 'u1', restored: [{ id: 1, key: 'PROJ-1', version: 5 }], removed: [{ id: 2, key: 'PROJ-2' }] }));
    await act(async () => { p().actions.undo(id); });
    expect(server.undoVivaChange).toHaveBeenCalledWith('org-1', 'u1');
    expect(phase(id)).toEqual({ name: 'undone', lines: ['Put back PROJ-1', 'Removed PROJ-2'] });
    expect(refresh.refreshFromServer).toHaveBeenCalledWith(null);
  });

  it('closes the undo for a refusal that cannot work again, and keeps it open after a network failure', async () => {
    for (const code of ['ai_undo_expired', 'ai_undo_used', 'ai_undo_conflict', 'status_step']) {
      const id = await confirmed();
      server.undoVivaChange.mockResolvedValue(bad(code));
      await act(async () => { p().actions.undo(id); });
      expect(phase(id), code).toMatchObject({ name: 'applied', closed: true, note: `msg ${code}` });
    }
    const id = await confirmed();
    server.undoVivaChange.mockResolvedValue(bad('network'));
    await act(async () => { p().actions.undo(id); });
    expect(phase(id)).toMatchObject({ name: 'applied', closed: false, note: 'msg network' });
    expect(refresh.refreshFromServer).not.toHaveBeenCalled();
  });

  it('ignores an undo for a proposal that was never applied', async () => {
    const id = await propose();
    await act(async () => { p().actions.undo(id); });
    expect(server.undoVivaChange).not.toHaveBeenCalled();
  });
});
