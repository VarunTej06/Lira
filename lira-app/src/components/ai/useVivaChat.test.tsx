import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage } from '../../services/aiAgentService';
import type { Space } from '../../types/space';
import { cleanup, mount } from '../../test/render';
import { makeSpace } from '../../test/factories';
import { useVivaChat } from './useVivaChat';
import { must } from '../../utils/must';

const agent = vi.hoisted(() => ({ processUserMessage: vi.fn(), confirmAndRun: vi.fn(), undoAction: vi.fn() }));
vi.mock('../../services/aiAgentService', () => agent);

type Chat = ReturnType<typeof useVivaChat>;
type Opts = Parameters<typeof useVivaChat>[0];
const held: { chat?: Chat } = {};
const keep = (c: Chat) => { held.chat = c; };
function Probe(props: Opts) { keep(useVivaChat(props)); return null; }
const current = () => must(held.chat);
const spaces: Space[] = [makeSpace({ id: 1 }), makeSpace({ id: 2, key: 'B' })];
const base: Opts = { activeSpace: spaces[0], spaces, confirmWrites: true, isOpen: false };
const answer = (over: Partial<ChatMessage> = {}): ChatMessage => ({ id: 'a1', sender: 'assistant', text: 'Reply', timestamp: new Date(0), ...over });
const flush = (ms = 600) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('the chat with Viva', () => {
  it('starts with a welcome that counts the spaces, and clear brings it back', async () => {
    mount(<Probe {...base} />);
    expect(current().messages).toHaveLength(1);
    expect(current().messages[0].text).toContain('2 spaces');
    agent.processUserMessage.mockResolvedValue(answer());
    await act(async () => { current().send('hello'); });
    await flush();
    expect(current().messages.length).toBeGreaterThan(1);
    act(() => current().clear());
    expect(current().messages.map(m => m.id)).toEqual(['welcome']);
  });

  it('sends what the person typed, shows it, clears the box and adds the answer', async () => {
    agent.processUserMessage.mockResolvedValue(answer({ text: 'Three open' }));
    mount(<Probe {...base} />);
    act(() => current().setInput('  what is open?  '));
    await act(async () => { current().send(); });
    expect(current().loading).toBe(true);
    expect(current().input).toBe('');
    await flush();
    expect(agent.processUserMessage).toHaveBeenCalledWith('what is open?', spaces[0], spaces, 'agent', { confirmWrites: true });
    expect(current().messages.slice(-2).map(m => [m.sender, m.text])).toEqual([['user', 'what is open?'], ['assistant', 'Three open']]);
    expect(current().loading).toBe(false);
  });

  it('ignores an empty message and a second message while one is on its way', async () => {
    agent.processUserMessage.mockResolvedValue(answer());
    mount(<Probe {...base} />);
    await act(async () => { current().send('   '); });
    expect(agent.processUserMessage).not.toHaveBeenCalled();
    await act(async () => { current().send('one'); });
    await act(async () => { current().send('two'); });
    await flush();
    expect(agent.processUserMessage).toHaveBeenCalledTimes(1);
  });

  it('says something went wrong when the request fails, and lets the person try again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    agent.processUserMessage.mockRejectedValue(new Error('boom'));
    mount(<Probe {...base} />);
    await act(async () => { current().send('x'); });
    await flush();
    expect(current().messages.at(-1)?.text).toContain('Something went wrong');
    expect(current().loading).toBe(false);
  });

  it('runs a previewed change on confirm and marks it confirmed', async () => {
    agent.confirmAndRun.mockResolvedValue(answer({ text: 'Done it' }));
    mount(<Probe {...base} />);
    const pending = answer({ id: 'p1', pending: { prompt: 'move LIRA-1 to done', state: 'waiting' } });
    agent.processUserMessage.mockResolvedValue(pending);
    await act(async () => { current().send('move it'); });
    await flush();
    await act(async () => { await current().resolvePending(pending, true); });
    expect(agent.confirmAndRun).toHaveBeenCalledWith('move LIRA-1 to done', spaces[0], spaces);
    expect(current().messages.find(m => m.id === 'p1')?.pending?.state).toBe('confirmed');
    expect(current().messages.at(-1)?.text).toBe('Done it');
  });

  it('drops a previewed change on cancel without running anything', async () => {
    mount(<Probe {...base} />);
    const pending = answer({ id: 'p2', pending: { prompt: 'delete all', state: 'waiting' } });
    agent.processUserMessage.mockResolvedValue(pending);
    await act(async () => { current().send('go'); });
    await flush();
    await act(async () => { await current().resolvePending(pending, false); });
    expect(agent.confirmAndRun).not.toHaveBeenCalled();
    expect(current().messages.find(m => m.id === 'p2')?.pending?.state).toBe('cancelled');
  });

  it('does nothing for a change that was already decided', async () => {
    mount(<Probe {...base} />);
    await act(async () => { await current().resolvePending(answer({ pending: { prompt: 'p', state: 'confirmed' } }), true); });
    expect(agent.confirmAndRun).not.toHaveBeenCalled();
  });

  it('says nothing was changed when a confirmed action fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    agent.confirmAndRun.mockRejectedValue(new Error('nope'));
    mount(<Probe {...base} />);
    await act(async () => { await current().resolvePending(answer({ pending: { prompt: 'p', state: 'waiting' } }), true); });
    expect(current().messages.at(-1)?.text).toContain('Nothing was changed');
    expect(current().loading).toBe(false);
  });

  it('undoes a change and says how many tickets were put back', async () => {
    agent.undoAction.mockResolvedValue(2);
    mount(<Probe {...base} />);
    const done = answer({ id: 'u1', undo: { id: 'u', changed: 2, state: 'available' } });
    agent.processUserMessage.mockResolvedValue(done);
    await act(async () => { current().send('go'); });
    await flush();
    await act(async () => { await current().undo(done); });
    expect(agent.undoAction).toHaveBeenCalledWith('u');
    expect(current().messages.find(m => m.id === 'u1')?.undo?.state).toBe('undone');
    expect(current().messages.at(-1)?.text).toContain('2 tickets put back');
  });

  it('says it can no longer undo one that is too old, and singular for one ticket', async () => {
    mount(<Probe {...base} />);
    agent.undoAction.mockResolvedValueOnce(null).mockResolvedValueOnce(1);
    await act(async () => { await current().undo(answer({ undo: { id: 'x', changed: 1, state: 'available' } })); });
    expect(current().messages.at(-1)?.text).toContain('no longer undo');
    await act(async () => { await current().undo(answer({ undo: { id: 'y', changed: 1, state: 'available' } })); });
    expect(current().messages.at(-1)?.text).toContain('1 ticket put back');
    await act(async () => { await current().undo(answer({ undo: { id: 'z', changed: 1, state: 'undone' } })); });
    expect(agent.undoAction).toHaveBeenCalledTimes(2);
  });

  it('sends a prompt handed in from elsewhere once the chat is open, then clears it', async () => {
    agent.processUserMessage.mockResolvedValue(answer());
    const clear = vi.fn();
    const handle = mount(<Probe {...base} isOpen={false} initialPrompt="plan the sprint" onClearInitialPrompt={clear} />);
    await flush();
    expect(agent.processUserMessage).not.toHaveBeenCalled();
    handle.rerender(<Probe {...base} isOpen initialPrompt="plan the sprint" onClearInitialPrompt={clear} />);
    await flush();
    expect(agent.processUserMessage).toHaveBeenCalledWith('plan the sprint', spaces[0], spaces, 'agent', { confirmWrites: true });
    expect(clear).toHaveBeenCalled();
  });
});
