import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Space } from '../../types/space';
import { cleanup, mount } from '../../test/render';
import { makeSpace } from '../../test/factories';
import { setActiveOrg } from '../../utils/hostedOrg';
import { useVivaChat } from './useVivaChat';
import { must } from '../../utils/must';

const agent = vi.hoisted(() => ({ processUserMessage: vi.fn(), confirmAndRun: vi.fn(), undoAction: vi.fn() }));
vi.mock('../../services/aiAgentService', () => agent);
const edition = vi.hoisted(() => ({ hosted: true }));
vi.mock('../../utils/edition', () => ({ isHosted: () => edition.hosted }));
const route = vi.hoisted(() => ({ goesToServer: vi.fn() }));
vi.mock('./vivaRoute', () => route);
const server = vi.hoisted(() => ({ sendVivaMessage: vi.fn(), confirmVivaPreview: vi.fn(), undoVivaChange: vi.fn() }));
vi.mock('../../services/vivaServer', () => server);
const refresh = vi.hoisted(() => ({ refreshFromServer: vi.fn() }));
vi.mock('../../services/hostedRefresh', () => refresh);

type Chat = ReturnType<typeof useVivaChat>;
type Opts = Parameters<typeof useVivaChat>[0];
const held: { chat?: Chat } = {};
const keep = (c: Chat) => { held.chat = c; };
function Probe(props: Opts) { keep(useVivaChat(props)); return null; }
const chat = () => must(held.chat);
const spaces: Space[] = [makeSpace({ id: 3 })];
const base: Opts = { activeSpace: spaces[0], spaces, confirmWrites: false, isOpen: false };
const preview = { id: 'p1', summary: ['Move PROJ-1 to Done'], changes: [], dropped: [], expiresAt: '2026-12-12T10:10:00.000Z' };
const ok = <T,>(data: T) => ({ ok: true as const, data });
const bad = (code: string, message: string) => ({ ok: false as const, code, status: 400, message });
const lastId = () => must(chat().messages.at(-1)).id;
const say = async (text: string) => { await act(async () => { await chat().send(text); }); };

beforeEach(() => {
  vi.clearAllMocks();
  edition.hosted = true;
  setActiveOrg('org-1');
  route.goesToServer.mockResolvedValue(true);
  refresh.refreshFromServer.mockResolvedValue(undefined);
  agent.processUserMessage.mockResolvedValue({ id: 'local', sender: 'assistant', text: 'Local answer', timestamp: new Date(0) });
  mount(<Probe {...base} />);
});
afterEach(() => { cleanup(); setActiveOrg(null); });

describe('the chat in the hosted edition', () => {
  it('sends a change to the server with the active space and shows the reply and its preview card state', async () => {
    server.sendVivaMessage.mockResolvedValue(ok({ reply: 'I can do that.', preview }));
    await say('move PROJ-1 to done');
    expect(server.sendVivaMessage).toHaveBeenCalledWith('org-1', 'move PROJ-1 to done', 3);
    expect(agent.processUserMessage).not.toHaveBeenCalled();
    expect(chat().messages.at(-1)?.text).toBe('I can do that.');
    expect(chat().proposals[lastId()]?.phase).toEqual({ name: 'waiting' });
    expect(chat().loading).toBe(false);
  });

  it('shows a reply with no preview as plain text', async () => {
    server.sendVivaMessage.mockResolvedValue(ok({ reply: 'Nothing to change.' }));
    await say('move PROJ-1 to done');
    expect(chat().messages.at(-1)?.text).toBe('Nothing to change.');
    expect(Object.keys(chat().proposals)).toHaveLength(0);
  });

  it('confirms through the proposal actions, refreshes the tickets, and undoes', async () => {
    server.sendVivaMessage.mockResolvedValue(ok({ reply: 'ok', preview }));
    await say('move PROJ-1 to done');
    const id = lastId();
    server.confirmVivaPreview.mockResolvedValue(ok({ previewId: 'p1', applied: { changes: [], created: [], updated: [{ id: 1, key: 'PROJ-1', version: 2 }] }, undoId: 'u1', undoUntil: '2026-12-13T10:00:00.000Z' }));
    await act(async () => { chat().proposalActions.confirm(id); });
    expect(chat().proposals[id]?.phase).toMatchObject({ name: 'applied', lines: ['Updated PROJ-1'] });
    expect(refresh.refreshFromServer).toHaveBeenCalledTimes(1);
    server.undoVivaChange.mockResolvedValue(ok({ undoId: 'u1', restored: [{ id: 1, key: 'PROJ-1', version: 3 }], removed: [] }));
    await act(async () => { chat().proposalActions.undo(id); });
    expect(chat().proposals[id]?.phase).toEqual({ name: 'undone', lines: ['Put back PROJ-1'] });
    expect(refresh.refreshFromServer).toHaveBeenCalledTimes(2);
  });

  it('says calmly what is wrong when Viva is off, or cannot write', async () => {
    server.sendVivaMessage.mockResolvedValue(bad('ai_off', 'Viva is turned off for this workspace. An Owner or Admin can turn it on in Settings.'));
    await say('move PROJ-1 to done');
    expect(chat().messages.at(-1)?.text).toContain('Viva is turned off for this workspace.');
    server.sendVivaMessage.mockResolvedValue(bad('ai_writes_off', 'Viva can answer but cannot make changes in this workspace.'));
    await say('move PROJ-1 to done');
    expect(chat().messages.at(-1)?.text).toContain('cannot make changes');
  });

  it('shows plain chat from the server as text with no preview card', async () => {
    server.sendVivaMessage.mockResolvedValue(ok({ reply: 'Hello! Ask me about your tickets.' }));
    await say('hello');
    expect(server.sendVivaMessage).toHaveBeenCalledWith('org-1', 'hello', 3);
    expect(agent.processUserMessage).not.toHaveBeenCalled();
    expect(chat().messages.at(-1)?.text).toBe('Hello! Ask me about your tickets.');
    expect(Object.keys(chat().proposals)).toHaveLength(0);
  });

  it('keeps reads on the existing path and forces confirmation for what the browser still handles', async () => {
    route.goesToServer.mockResolvedValue(false);
    await say('show the risk radar');
    expect(server.sendVivaMessage).not.toHaveBeenCalled();
    expect(agent.processUserMessage).toHaveBeenCalledWith('show the risk radar', spaces[0], spaces, 'agent', { confirmWrites: true });
  });

  it('answers on the existing path when no workspace is chosen', async () => {
    setActiveOrg(null);
    await say('move PROJ-1 to done');
    expect(route.goesToServer).not.toHaveBeenCalled();
    expect(agent.processUserMessage).toHaveBeenCalledTimes(1);
  });

  it('says something went wrong when the request itself fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    server.sendVivaMessage.mockRejectedValue(new Error('boom'));
    await say('move PROJ-1 to done');
    expect(chat().messages.at(-1)?.text).toContain('Something went wrong');
    expect(chat().loading).toBe(false);
  });
});

describe('the chat in the local edition', () => {
  it('never asks the server and uses its own setting for confirmation', async () => {
    edition.hosted = false;
    vi.useFakeTimers();
    mount(<Probe {...base} />);
    await act(async () => { chat().send('move PROJ-1 to done'); await vi.advanceTimersByTimeAsync(600); });
    vi.useRealTimers();
    expect(route.goesToServer).not.toHaveBeenCalled();
    expect(server.sendVivaMessage).not.toHaveBeenCalled();
    expect(agent.processUserMessage).toHaveBeenCalledWith('move PROJ-1 to done', spaces[0], spaces, 'agent', { confirmWrites: false });
  });
});
