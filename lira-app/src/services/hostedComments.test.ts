import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db/db';
import { makeIssue } from '../test/factories';
import { setActiveOrg } from '../utils/hostedOrg';
import type { Comment } from '../types/issue';
import { must } from '../utils/must';
import { addComment, editComment } from './hostedComments';

const mocks = vi.hoisted(() => ({ hosted: false, updateIssue: vi.fn(async () => undefined), add: vi.fn(), edit: vi.fn(), alertDialog: vi.fn(async () => undefined) }));
vi.mock('../utils/edition', () => ({ isHosted: () => mocks.hosted }));
vi.mock('../hooks/useIssues', () => ({ updateIssue: mocks.updateIssue }));
vi.mock('./workspaceApi', () => ({ addCommentOnServer: mocks.add, editCommentOnServer: mocks.edit }));
vi.mock('../components/common/dialogStore', () => ({ alertDialog: mocks.alertDialog }));

const mine: Comment = { id: 'c1', author: 'VY', authorInitials: 'VY', content: '<p>one</p>', createdAt: new Date('2026-12-01T10:00:00Z') };
const issue = { ...makeIssue({ id: 10, title: 'T', version: 1 }), id: 10, comments: [mine] };
const fromServer = { ...issue, version: 2, comments: [{ ...mine, authorId: 'u-1' }, { ...mine, id: 'c2', content: '<p>two</p>' }], activity: [] };

beforeEach(async () => {
  mocks.hosted = false;
  for (const f of [mocks.updateIssue, mocks.add, mocks.edit, mocks.alertDialog]) f.mockClear();
  await db.issues.clear();
  await db.issues.put({ ...issue, title: 'Edited here, not yet sent' });
  setActiveOrg('org-1');
});
afterEach(() => setActiveOrg(null));

describe('local edition', () => {
  it('adds a comment by writing the ticket, as before', async () => {
    const next = { ...mine, id: 'c2' };
    expect(await addComment(issue, next)).toEqual([mine, next]);
    expect(mocks.updateIssue).toHaveBeenCalledWith(10, { comments: [mine, next] });
    expect(mocks.add).not.toHaveBeenCalled();
  });

  it('edits a comment and stamps the edit time', async () => {
    const [changed] = must(await editComment(issue, 'c1', '<p>new</p>', []));
    expect(changed).toMatchObject({ id: 'c1', content: '<p>new</p>' });
    expect(changed.updatedAt).toBeInstanceOf(Date);
  });
});

describe('hosted edition', () => {
  beforeEach(() => { mocks.hosted = true; });

  it('asks the server, shows its comments and keeps an unsent edit of the ticket', async () => {
    mocks.add.mockResolvedValue({ ok: true, data: fromServer });
    const comments = await addComment(issue, { ...mine, id: 'local' });
    expect(mocks.add).toHaveBeenCalledWith('org-1', 10, '<p>one</p>');
    expect(comments).toEqual(fromServer.comments);
    expect(mocks.updateIssue).not.toHaveBeenCalled();
    expect(await db.issues.get(10)).toMatchObject({ title: 'Edited here, not yet sent', version: 2, comments: fromServer.comments });
  });

  it('edits through the server too', async () => {
    mocks.edit.mockResolvedValue({ ok: true, data: fromServer });
    await editComment(issue, 'c1', '<p>new</p>', []);
    expect(mocks.edit).toHaveBeenCalledWith('org-1', 10, 'c1', '<p>new</p>');
  });

  it('a refusal tells the person, returns null and leaves the cache alone', async () => {
    mocks.edit.mockResolvedValue({ ok: false, status: 403, message: 'Only the author can edit a comment.' });
    expect(await editComment(issue, 'c1', 'x', [])).toBeNull();
    expect(mocks.alertDialog).toHaveBeenCalledWith({ title: 'Comment not saved', message: 'Only the author can edit a comment.' });
    expect(await db.issues.get(10)).toMatchObject({ version: 1 });
  });

  it('with no organisation it refuses without calling the server', async () => {
    setActiveOrg(null);
    expect(await addComment(issue, mine)).toBeNull();
    expect(mocks.add).not.toHaveBeenCalled();
    expect(mocks.alertDialog).toHaveBeenCalled();
  });
});
