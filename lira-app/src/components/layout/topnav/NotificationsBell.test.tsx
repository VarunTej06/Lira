import { afterEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, press, q, qa, settle } from '../../../test/render';
import { makeIssue } from '../../../test/factories';
import { must } from '../../../utils/must';
import { NotificationsBell } from './NotificationsBell';

afterEach(cleanup);

const now = new Date();
const created = makeIssue({ key: 'N-1', title: 'First', activity: [{ id: 'a1', type: 'created', author: 'Maya', timestamp: now, text: '' }] as never });
const bell = () => must(q('button[aria-label="Notifications"]'));

describe('NotificationsBell', () => {
  it('shows the unread dot on the bell and keeps the list closed until pressed', () => {
    mount(<NotificationsBell issues={[created]} />);
    expect(bell().querySelector('span.bg-red-500')).not.toBeNull();
    expect(document.body.textContent).not.toContain('Only unread');
  });
  it('opens the list on a click and closes it with Escape', async () => {
    mount(<NotificationsBell issues={[created]} />);
    await click(bell());
    expect(document.body.textContent).toContain('Only unread');
    await press('Escape');
    expect(document.body.textContent).not.toContain('Only unread');
  });
  it('closes on a click outside', async () => {
    mount(<NotificationsBell issues={[created]} />);
    await click(bell());
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await settle(5);
    expect(document.body.textContent).not.toContain('Only unread');
  });
  it('marking everything read removes the dot and the mark-all button', async () => {
    mount(<NotificationsBell issues={[created]} />);
    await click(bell());
    await click(byText('button', 'Mark all as read'));
    expect(bell().querySelector('span.bg-red-500')).toBeNull();
    expect(byText('button', 'Mark all as read')).toBeUndefined();
  });
  it('filters by category tab, and only-unread empties the list once everything is read', async () => {
    mount(<NotificationsBell issues={[created]} />);
    await click(bell());
    await click(byText('button', 'Closed'));
    expect(document.body.textContent).toContain('No notifications in this view');
    await click(byText('button', 'All'));
    await click(byText('button', 'Mark all as read'));
    await click(must(q('input[type="checkbox"]')));
    expect(document.body.textContent).toContain('No notifications in this view');
  });
  it('opens the ticket of a notification and closes the list', async () => {
    const onSelect = vi.fn();
    mount(<NotificationsBell issues={[created]} onSelectIssue={onSelect} />);
    await click(bell());
    const link = qa('a').find(a => a.textContent?.includes('N-1'));
    await click(link);
    expect(onSelect).toHaveBeenCalledWith(created);
    expect(document.body.textContent).not.toContain('Only unread');
  });
});
