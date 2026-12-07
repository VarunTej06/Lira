import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db/db';
import { makeIssue } from '../test/factories';
import { setActiveOrg } from '../utils/hostedOrg';
import type { Comment } from '../types/issue';
import { must } from '../utils/must';
import { addComment, editComment } from './hostedComments';
import { draftFile } from './commentUploads';

const mocks = vi.hoisted(() => ({ hosted: false, updateIssue: vi.fn(async () => undefined), add: vi.fn(), edit: vi.fn(), alertDialog: vi.fn(async () => undefined), upload: vi.fn() }));
vi.mock('../utils/edition', () => ({ isHosted: () => mocks.hosted }));
vi.mock('../hooks/useIssues', () => ({ updateIssue: mocks.updateIssue }));
vi.mock('./workspaceApi', () => ({ addCommentOnServer: mocks.add, editCommentOnServer: mocks.edit }));
vi.mock('./attachmentsApi', () => ({ uploadAttachment: mocks.upload }));
vi.mock('../components/common/dialogStore', () => ({ alertDialog: mocks.alertDialog }));

const mine: Comment = { id: 'c1', author: 'VY', authorInitials: 'VY', content: '<p>one</p>', createdAt: new Date('2026-12-01T10:00:00Z') };
const issue = { ...makeIssue({ id: 10, title: 'T', version: 1 }), id: 10, comments: [mine] };
const fromServer = { ...issue, version: 2, comments: [{ ...mine, authorId: 'u-1' }, { ...mine, id: 'c2', content: '<p>two</p>' }], activity: [] };

beforeEach(async () => {
  mocks.hosted = false;
  for (const f of [mocks.updateIssue, mocks.add, mocks.edit, mocks.alertDialog, mocks.upload]) f.mockClear();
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
    expect(mocks.add).toHaveBeenCalledWith('org-1', 10, '<p>one</p>', []);
    expect(comments).toEqual(fromServer.comments);
    expect(mocks.updateIssue).not.toHaveBeenCalled();
    expect(await db.issues.get(10)).toMatchObject({ title: 'Edited here, not yet sent', version: 2, comments: fromServer.comments });
  });

  it('edits through the server too', async () => {
    mocks.edit.mockResolvedValue({ ok: true, data: fromServer });
    await editComment(issue, 'c1', '<p>new</p>', []);
    expect(mocks.edit).toHaveBeenCalledWith('org-1', 10, 'c1', '<p>new</p>', []);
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

  describe('with files', () => {
    const served = (id: string) => ({ ok: true, data: { id, ticketId: 10, name: 'a.png', size: 1, type: 'image/png', createdAt: '2026-12-01T10:00:00Z' } });

    it('uploads each new file to the ticket, then posts the comment with the ids the server gave', async () => {
      mocks.upload.mockResolvedValueOnce(served('s1')).mockResolvedValueOnce(served('s2'));
      mocks.add.mockResolvedValue({ ok: true, data: fromServer });
      const files = [draftFile(new File(['a'], 'a.png', { type: 'image/png' })), draftFile(new File(['b'], 'b.pdf'))];
      await addComment(issue, { ...mine, attachments: files });
      expect(mocks.upload.mock.calls.map(c => [c[0], c[1], c[2].name])).toEqual([['org-1', 10, 'a.png'], ['org-1', 10, 'b.pdf']]);
      expect(mocks.add).toHaveBeenCalledWith('org-1', 10, '<p>one</p>', ['s1', 's2']);
    });

    it('an edit keeps the files already on the server and adds the new one', async () => {
      mocks.upload.mockResolvedValue(served('s3'));
      mocks.edit.mockResolvedValue({ ok: true, data: fromServer });
      const kept = { id: 'old-1', name: 'old.png', size: 1, type: 'image/png', createdAt: new Date() };
      await editComment(issue, 'c1', '<p>new</p>', [kept, draftFile(new File(['c'], 'c.png'))]);
      expect(mocks.edit).toHaveBeenCalledWith('org-1', 10, 'c1', '<p>new</p>', ['old-1', 's3']);
    });

    it('a failed upload posts nothing, tells the person which file and why, and a retry does not upload the first file again', async () => {
      mocks.upload.mockResolvedValueOnce(served('s1')).mockResolvedValueOnce({ ok: false, status: 400, message: 'Some fields need attention.', fields: { size: 'This file is over 25 MB.' } });
      const files = [draftFile(new File(['a'], 'a.png')), draftFile(new File(['b'], 'big.zip'))];
      expect(await addComment(issue, { ...mine, attachments: files })).toBeNull();
      expect(mocks.add).not.toHaveBeenCalled();
      expect(mocks.alertDialog).toHaveBeenCalledWith({ title: 'Comment not saved', message: 'big.zip: This file is over 25 MB.' });
      mocks.upload.mockResolvedValueOnce(served('s2'));
      mocks.add.mockResolvedValue({ ok: true, data: fromServer });
      await addComment(issue, { ...mine, attachments: files });
      expect(mocks.upload).toHaveBeenCalledTimes(3);
      expect(mocks.add).toHaveBeenCalledWith('org-1', 10, '<p>one</p>', ['s1', 's2']);
    });
  });
});
