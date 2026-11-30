import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, click, mount, q } from '../../test/render';
import { must } from '../../utils/must';

const hook = vi.hoisted(() => ({ state: null as null | Record<string, unknown> }));
vi.mock('./detail/useIssueDetail', () => ({ useIssueDetail: () => hook.state }));
vi.mock('./detail/IssueHeader', () => ({ IssueHeader: () => <div data-testid="header" /> }));
vi.mock('./detail/IssueMain', () => ({ IssueMain: () => <div data-testid="main" /> }));
vi.mock('./detail/IssueSidebar', () => ({ IssueSidebar: () => <div data-testid="sidebar" /> }));
vi.mock('../common/ConfirmDeleteModal', () => ({
  ConfirmDeleteModal: (p: { isOpen: boolean; issueKey: string; childCount: number; isEpic: boolean; onClose: () => void; onConfirm: () => void }) => (
    p.isOpen ? <div data-testid="confirm" data-key={p.issueKey} data-children={p.childCount} data-epic={String(p.isEpic)}><button type="button" data-testid="yes" onClick={p.onConfirm}>yes</button><button type="button" data-testid="no" onClick={p.onClose}>no</button></div> : null
  ),
}));

import { IssueDetailModal } from './IssueDetailModal';

afterEach(() => { cleanup(); hook.state = null; });

const state = (over: Record<string, unknown> = {}) => ({
  onClose: vi.fn(), bannerColor: '#00875A', local: { key: 'AAA-1', title: 'T', type: 'task' }, showDeleteConfirm: false, setShowDeleteConfirm: vi.fn(),
  handleConfirmDelete: vi.fn(), childCount: 0, savedToast: false, ...over,
});
const show = () => mount(<IssueDetailModal issue={null} onClose={vi.fn()} />);

describe('IssueDetailModal', () => {
  it('edge case: shows nothing when there is no ticket open', () => {
    hook.state = null;
    show();
    expect(q('[data-testid="header"]')).toBeNull();
  });

  it('puts the header, the main part and the sidebar together', () => {
    hook.state = state();
    show();
    expect(q('[data-testid="header"]')).not.toBeNull();
    expect(q('[data-testid="main"]')).not.toBeNull();
    expect(q('[data-testid="sidebar"]')).not.toBeNull();
  });

  it('a click on the dark area outside closes it, a click inside does not', async () => {
    const s = state();
    hook.state = s;
    show();
    await click(q('[data-testid="main"]'));
    expect(s.onClose).not.toHaveBeenCalled();
    await click(must(q('.fixed.inset-0')));
    expect(s.onClose).toHaveBeenCalledTimes(1);
  });

  it('asks before deleting, naming the ticket and its child count, and passes the answers on', async () => {
    const s = state({ showDeleteConfirm: true, childCount: 3, local: { key: 'EP-1', title: 'Big', type: 'epic' } });
    hook.state = s;
    show();
    const box = must(q('[data-testid="confirm"]'));
    expect(box.getAttribute('data-key')).toBe('EP-1');
    expect(box.getAttribute('data-children')).toBe('3');
    expect(box.getAttribute('data-epic')).toBe('true');
    await click(q('[data-testid="yes"]'));
    expect(s.handleConfirmDelete).toHaveBeenCalledTimes(1);
    await click(q('[data-testid="no"]'));
    expect(s.setShowDeleteConfirm).toHaveBeenCalledWith(false);
  });

  it('edge case: no delete question is shown until deleting is asked for', () => {
    hook.state = state({ showDeleteConfirm: false });
    show();
    expect(q('[data-testid="confirm"]')).toBeNull();
  });

  it('shows the saved note only right after saving', () => {
    hook.state = state({ savedToast: true });
    show();
    expect(document.body.textContent).toContain('Saved');
    cleanup();
    hook.state = state();
    show();
    expect(document.body.textContent).not.toContain('Saved');
  });
});
