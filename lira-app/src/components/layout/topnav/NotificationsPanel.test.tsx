import { afterEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, q, qa } from '../../../test/render';
import { makeIssue } from '../../../test/factories';
import type { Notification } from '../../../utils/notifications';
import { must } from '../../../utils/must';
import { NotificationsPanel } from './NotificationsPanel';

afterEach(cleanup);

const issue = makeIssue({ key: 'ABC-7', title: 'Fix the login' });
const notif = (over: Partial<Notification> = {}): Notification => ({ id: 'n1', issue, author: 'Maya', category: 'created', actionText: 'created this ticket', createdAt: new Date(), ...over });

function panel(over: Partial<Parameters<typeof NotificationsPanel>[0]> = {}) {
  const h = { setOnlyUnread: vi.fn(), setActiveTab: vi.fn(), onMarkAllRead: vi.fn(), onOpen: vi.fn() };
  mount(<NotificationsPanel notifications={[notif()]} hasUnread onlyUnread={false} activeTab="all" {...h} {...over} />);
  return h;
}

describe('NotificationsPanel', () => {
  it('lists who did what to which ticket, with the count and a kind badge', () => {
    panel();
    const text = document.body.textContent ?? '';
    for (const part of ['Maya', 'created this ticket', 'ABC-7', 'Fix the login', '+ Created']) expect(text).toContain(part);
    expect(must(q('span.font-mono')).textContent).toBe('1');
  });
  it('opens the ticket from its key link and from the row', async () => {
    const h = panel();
    await click(q('a[title="Open ABC-7"]'));
    expect(h.onOpen).toHaveBeenCalledWith(issue);
    await click(q('[role="button"]'));
    expect(h.onOpen).toHaveBeenCalledTimes(2);
  });
  it('shows the edited and closed badges', () => {
    panel({ notifications: [notif({ id: 'a', category: 'edited' }), notif({ id: 'b', category: 'closed' })] });
    expect(document.body.textContent).toContain('Edited');
    expect(document.body.textContent).toContain('✓ Closed');
  });
  it('switches tabs, toggles only-unread and marks everything read', async () => {
    const h = panel();
    await click(byText('button', 'Closed'));
    expect(h.setActiveTab).toHaveBeenCalledWith('closed');
    await click(must(q('input[type="checkbox"]')));
    expect(h.setOnlyUnread).toHaveBeenCalledWith(true);
    await click(byText('button', 'Mark all as read'));
    expect(h.onMarkAllRead).toHaveBeenCalled();
  });
  it('shows an empty message and no mark-all button when there is nothing', () => {
    panel({ notifications: [], hasUnread: false });
    expect(document.body.textContent).toContain('No notifications in this view');
    expect(byText('button', 'Mark all as read')).toBeUndefined();
  });
  it('marks a row with an unread dot only while something is unread', () => {
    panel();
    expect(qa('span.rounded-full').length).toBe(1);
    cleanup();
    panel({ hasUnread: false });
    expect(qa('span.rounded-full').length).toBe(0);
  });
});
