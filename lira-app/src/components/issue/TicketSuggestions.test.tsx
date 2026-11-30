import { afterEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, q, settle } from '../../test/render';
import { TicketSuggestions } from './TicketSuggestions';
import { makeIssue } from '../../test/factories';
import type { Priority } from '../../types/issue';

afterEach(cleanup);

function show(over: Partial<Parameters<typeof TicketSuggestions>[0]> = {}) {
  const cb = { onAddLabel: vi.fn(), onPriority: vi.fn(), onEpic: vi.fn(), onOpenIssue: vi.fn() };
  const props = {
    title: 'Fix the login page crash on Safari', description: '', type: 'bug', spaceId: 1, existing: [], labels: '', priority: 'medium' as Priority, ...cb, ...over,
  };
  mount(<TicketSuggestions {...props} />);
  return cb;
}

describe('TicketSuggestions', () => {
  it('edge case: shows nothing for a title shorter than 4 characters', async () => {
    show({ title: 'Fix' });
    await settle(400);
    expect(q('[data-testid="ticket-suggestions"]')).toBeNull();
  });

  it('shows nothing when the title has no useful hint', async () => {
    show({ title: 'Plain words only here', type: 'task' });
    await settle(400);
    expect(q('[data-testid="ticket-suggestions"]')).toBeNull();
  });

  it('suggests a priority and label from the words, and applies them only when clicked', async () => {
    const cb = show({ title: 'Production crash on checkout page' });
    await settle(400);
    expect(cb.onPriority).not.toHaveBeenCalled();
    await click(byText('button', /^Priority: highest/));
    expect(cb.onPriority).toHaveBeenCalledWith('highest');
    await click(byText('button', '+ bug'));
    expect(cb.onAddLabel).toHaveBeenCalledWith('bug');
  });

  it('hides a label that is already typed', async () => {
    show({ title: 'Production crash on checkout page', labels: 'Bug' });
    await settle(400);
    expect(byText('button', '+ bug')).toBeUndefined();
  });

  it('suggests the epic whose tickets read alike', async () => {
    const epic = makeIssue({ type: 'epic', title: 'Checkout flow', key: 'EP-1' });
    const kid = makeIssue({ title: 'Checkout payment form', parentId: epic.id });
    const cb = show({ title: 'Checkout address validation', type: 'task', existing: [epic, kid] });
    await settle(400);
    await click(byText('button', /^Epic: EP-1/));
    expect(cb.onEpic).toHaveBeenCalledWith(epic.id);
  });

  it('lists a possible duplicate and opens it on click', async () => {
    const dup = makeIssue({ title: 'Fix the login page crash on Safari', key: 'DUP-1' });
    const cb = show({ existing: [dup] });
    await settle(400);
    const open = byText('button', /DUP-1/);
    await click(open);
    expect(cb.onOpenIssue).toHaveBeenCalledWith(dup);
    expect(q('[role="alert"]')?.textContent).toContain('Possible duplicate');
  });
});
