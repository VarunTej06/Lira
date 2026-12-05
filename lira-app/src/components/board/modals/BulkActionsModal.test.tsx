import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { byText, choose, cleanup, click, mount, qa } from '../../../test/render';
import { makeIssue, makeSpace } from '../../../test/factories';
import { BulkActionsModal } from './BulkActionsModal';

const edition = vi.hoisted(() => ({ hosted: true }));
vi.mock('../../../utils/edition', async importOriginal => ({ ...(await importOriginal<typeof import('../../../utils/edition')>()), isHosted: () => edition.hosted }));
const api = vi.hoisted(() => ({ updateIssue: vi.fn<(id: number, change: object) => Promise<void>>(async () => undefined) }));
vi.mock('../../../hooks/useIssues', () => api);
// Two people share a name: only their ids tell them apart.
vi.mock('../../../hooks/useAssignees', () => ({
  useAssigneeHint: () => null,
  useAssignees: () => [
    { value: '', label: 'Unassigned', initials: '' },
    { value: 'Sam Lee', label: 'Sam Lee (SL)', initials: 'SL', userId: 'id-sam-1' },
    { value: 'Sam Lee', label: 'Sam Lee (SL)', initials: 'SL', userId: 'id-sam-2' },
  ],
}));

const noop = () => undefined;
const edit = makeSpace({ id: 1, name: 'Alpha', myLevel: 'edit' });
const issues = [makeIssue({ id: 1, key: 'A-1', status: 'todo' }), makeIssue({ id: 2, key: 'A-2', status: 'inprogress' })];
const select = (label: string) => {
  const found = qa<HTMLSelectElement>('select').find(s => s.parentElement?.parentElement?.textContent?.includes(label));
  if (!found) throw new Error(`no ${label} choice`);
  return found;
};

beforeEach(() => { edition.hosted = true; api.updateIssue.mockClear(); });
afterEach(cleanup);

describe('bulk actions on a hosted space the person edits', () => {
  it('lists the four statuses in board order', () => {
    mount(<BulkActionsModal isOpen onClose={noop} space={edit} issues={issues} />);
    expect([...select('Change Status').options].map(o => o.text)).toEqual(['Backlog', 'To Do', 'In Progress', 'Done']);
  });

  it('moves only the tickets one step away and says how many were skipped', async () => {
    mount(<BulkActionsModal isOpen onClose={noop} space={edit} issues={issues} />);
    await click(byText('button', 'Select all'));
    await choose(select('Change Status'), 'done');
    await click(byText('button', 'Apply'));
    expect(api.updateIssue.mock.calls).toEqual([[2, { status: 'done' }]]);
    expect(document.body.textContent).toContain('1 of 2 skipped: one step at a time');
  });

  it('gives the tickets the very person picked when two share a name', async () => {
    mount(<BulkActionsModal isOpen onClose={noop} space={edit} issues={issues} />);
    await click(byText('button', 'Select all'));
    await choose(select('Reassign To'), 'id-sam-2');
    await click(qa<HTMLButtonElement>('button').filter(b => b.textContent === 'Apply')[2]);
    expect(api.updateIssue.mock.calls[0]).toEqual([1, { assignee: 'Sam Lee', assigneeInitials: 'SL', assigneeId: 'id-sam-2' }]);
  });

  it('skips nothing in the local edition, where there is no step limit', async () => {
    edition.hosted = false;
    mount(<BulkActionsModal isOpen onClose={noop} space={edit} issues={issues} />);
    await click(byText('button', 'Select all'));
    await choose(select('Change Status'), 'done');
    await click(byText('button', 'Apply'));
    expect(api.updateIssue.mock.calls.map(c => c[0])).toEqual([1, 2]);
  });
});
