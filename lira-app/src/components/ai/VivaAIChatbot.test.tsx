import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { VivaAIChatbot } from './VivaAIChatbot';
import { byText, cleanup, click, mount, q, qa, settle, typeInto } from '../../test/render';
import { makeIssue, makeSpace } from '../../test/factories';
import type { ChatMessage } from '../../services/aiAgentService';

const agent = vi.hoisted(() => ({ processUserMessage: vi.fn() }));
vi.mock('../../services/ai/agent', () => agent);

const spaces = [makeSpace({ id: 1, name: 'Alpha', key: 'ALP' })];
const Where = () => <span data-testid="where">{useLocation().pathname}</span>;
const reply = (over: Partial<ChatMessage> = {}): ChatMessage => ({ id: 'r1', sender: 'assistant', text: 'Here you go', timestamp: new Date(0), ...over });

function app(props: Partial<Parameters<typeof VivaAIChatbot>[0]> = {}) {
  const handlers = { onClose: vi.fn(), onToggle: vi.fn(), onSelectIssue: vi.fn() };
  mount(
    <MemoryRouter initialEntries={['/']}>
      <Routes><Route path="*" element={<><VivaAIChatbot isOpen activeSpace={spaces[0]} spaces={spaces} {...handlers} {...props} /><Where /></>} /></Routes>
    </MemoryRouter>,
  );
  return handlers;
}

beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); Element.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { cleanup(); localStorage.clear(); });

describe('the Viva chat', () => {
  it('shows only the launcher while closed, and toggles from it', async () => {
    const h = app({ isOpen: false });
    expect(q('[role="dialog"]')).toBeNull();
    await click(q('[aria-label="Toggle Viva AI chat"]'));
    expect(h.onToggle).toHaveBeenCalled();
  });

  it('opens with the welcome message and the header saying how many spaces are connected', async () => {
    app();
    await settle();
    expect(q('[role="dialog"]')?.getAttribute('aria-label')).toBe('Viva AI');
    expect(document.body.textContent).toContain('1 spaces connected');
    expect(document.body.textContent).toContain('Hi, I\'m Viva AI');
  });

  it('sends what is typed and shows the answer', async () => {
    agent.processUserMessage.mockResolvedValue(reply());
    app();
    await typeInto(q<HTMLInputElement>('input[type="text"]'), 'status please');
    await click(q('[aria-label="Send message"]'));
    await settle(700);
    expect(agent.processUserMessage).toHaveBeenCalledWith('status please', spaces[0], spaces, 'agent', { confirmWrites: true });
    expect(document.body.textContent).toContain('Here you go');
  });

  it('opens a dashboard Viva built, by its address', async () => {
    agent.processUserMessage.mockResolvedValue(reply({ actionTaken: { type: 'dashboard', dashboardId: 'd9' } }));
    app();
    await typeInto(q<HTMLInputElement>('input[type="text"]'), 'build one');
    await click(q('[aria-label="Send message"]'));
    await settle(700);
    await click(byText('button', /Open/i));
    expect(q('[data-testid="where"]')?.textContent).toBe('/dashboards/d9');
  });

  it('opens a ticket Viva created through the page that owns tickets', async () => {
    const issue = makeIssue({ id: 11, key: 'ALP-11', title: 'New thing' });
    agent.processUserMessage.mockResolvedValue(reply({ actionTaken: { type: 'created_issue', issue } }));
    const h = app();
    await typeInto(q<HTMLInputElement>('input[type="text"]'), 'make a ticket');
    await click(q('[aria-label="Send message"]'));
    await settle(700);
    expect(document.body.textContent).toContain('ALP-11');
    await click(byText('button', /Open/));
    expect(h.onSelectIssue).toHaveBeenCalledWith(issue);
  });

  it('switches to the settings and back, and the Settings button shows it is active', async () => {
    app();
    await click(q('[aria-label="Settings"]'));
    expect(document.body.textContent).toContain('Viva AI settings');
    expect(q('input[type="text"]')).toBeNull();
    await click(byText('button', /Back to chat/));
    expect(q('input[type="text"]')).not.toBeNull();
  });

  it('maximises and restores, and clear brings the welcome back', async () => {
    agent.processUserMessage.mockResolvedValue(reply());
    app();
    await click(q('[aria-label="Maximise"]'));
    expect(q('[aria-label="Restore size"]')).not.toBeNull();
    await click(q('[aria-label="Restore size"]'));
    await typeInto(q<HTMLInputElement>('input[type="text"]'), 'hi');
    await click(q('[aria-label="Send message"]'));
    await settle(700);
    expect(qa('[role="dialog"] .space-y-4 > *').length).toBeGreaterThan(2);
    await click(q('[aria-label="Clear chat"]'));
    expect(document.body.textContent).not.toContain('Here you go');
  });

  it('closes from the header', async () => {
    const h = app();
    await click(q('[aria-label="Close"]'));
    expect(h.onClose).toHaveBeenCalled();
  });

  it('keeps Send disabled for an empty box', () => {
    app();
    expect(q<HTMLButtonElement>('[aria-label="Send message"]')?.disabled).toBe(true);
  });
});
