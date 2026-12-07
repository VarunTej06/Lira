import { afterEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, q, qa } from '../../test/render';
import { must } from '../../utils/must';
import type { ActivityEntry, Comment } from '../../types/issue';

vi.mock('../common/CopyButton', () => ({ CopyButton: () => <span data-testid="copy" /> }));
vi.mock('../common/richtext/RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange, onSubmit, readOnly, ariaLabel }: { value: string; onChange: (v: string) => void; onSubmit?: () => void; readOnly?: boolean; ariaLabel?: string }) => (
    readOnly
      ? <div data-testid="readonly">{value}</div>
      : <div><input aria-label={ariaLabel} value={value} onChange={e => onChange(e.target.value)} /><button type="button" data-testid={`submit-${ariaLabel}`} onClick={onSubmit}>go</button></div>
  ),
}));

import { IssueActivityFeed } from './IssueActivityFeed';
import { NO_COMMENT_DRAFT, type CommentDraft } from './commentUtils';

afterEach(cleanup);

const comment = (id: string, over: Partial<Comment> = {}): Comment => ({ id, author: 'VY', authorInitials: 'VY', content: `<p>c-${id}</p>`, createdAt: new Date('2026-11-02T09:00:00'), ...over });
const entry = (id: string, over: Partial<ActivityEntry> = {}): ActivityEntry => ({ id, type: 'status', author: 'Sam', description: 'moved it', createdAt: new Date('2026-11-03T09:00:00'), ...over } as ActivityEntry);

function show(over: Partial<Parameters<typeof IssueActivityFeed>[0]> = {}) {
  const cb = { onAddComment: vi.fn(), onEditComment: vi.fn(), onDraftChange: vi.fn() };
  mount(<IssueActivityFeed comments={[]} activity={[]} draft={NO_COMMENT_DRAFT} {...cb} {...over} />);
  return cb;
}
const btn = (t: string | RegExp) => must(byText('button', t));

describe('IssueActivityFeed', () => {
  it('lists comments and activity newest first, and the tabs filter them', async () => {
    show({ comments: [comment('1')], activity: [entry('1', { oldValue: 'todo', newValue: 'done' })] });
    const text = () => document.body.textContent ?? '';
    expect(text().indexOf('moved it')).toBeLessThan(text().indexOf('c-1'));
    expect(text()).toContain('todo');
    await click(btn('Comments'));
    expect(text()).toContain('c-1');
    expect(text()).not.toContain('moved it');
    await click(btn('History'));
    expect(text()).toContain('moved it');
    expect(text()).not.toContain('c-1');
  });

  it('an empty ticket shows only the comment box', () => {
    show();
    expect(q('[data-testid="comment-placeholder"]')).not.toBeNull();
    expect(qa('time')).toHaveLength(0);
  });

  it('a created entry without a description reads "created this issue"', () => {
    show({ activity: [entry('1', { type: 'created', description: '', author: '' })] });
    expect(document.body.textContent).toContain('created this issue');
    expect(document.body.textContent).toContain('User');
  });

  it('a quick chip opens the composer with its text', async () => {
    const cb = show();
    await click(btn('Thanks!'));
    expect(cb.onDraftChange).toHaveBeenCalledWith({ html: '<p>Thanks! </p>', files: [] });
  });

  it('the placeholder opens the composer; Cancel clears the draft', async () => {
    const cb = show();
    await click(q('[data-testid="comment-placeholder"]'));
    expect(q('[data-testid="comment-composer"]')).not.toBeNull();
    await click(btn('Cancel'));
    expect(cb.onDraftChange).toHaveBeenCalledWith(NO_COMMENT_DRAFT);
    expect(q('[data-testid="comment-composer"]')).toBeNull();
  });

  it('saving a written comment adds it and clears the draft', async () => {
    const draft: CommentDraft = { html: '<p>Looks good</p>', files: [] };
    const cb = show({ draft });
    await click(q('[data-testid="comment-placeholder"]'));
    await click(q('[data-testid="post-comment"]'));
    expect(cb.onAddComment).toHaveBeenCalledWith(expect.objectContaining({ content: '<p>Looks good</p>', author: 'VY' }));
    expect(cb.onDraftChange).toHaveBeenCalledWith(NO_COMMENT_DRAFT);
  });

  it('a refused comment keeps what was written, and a refused edit keeps the editor open', async () => {
    const draft: CommentDraft = { html: '<p>Looks good</p>', files: [] };
    const cb = show({ draft, comments: [comment('1')] });
    cb.onAddComment.mockResolvedValue(false);
    cb.onEditComment.mockResolvedValue(false);
    await click(q('[data-testid="comment-placeholder"]'));
    await click(q('[data-testid="post-comment"]'));
    expect(cb.onDraftChange).not.toHaveBeenCalled();
    expect(q('[data-testid="comment-composer"]')).not.toBeNull();
    await click(q('[data-testid="edit-comment"]'));
    await click(q('[data-testid="save-comment-edit"]'));
    expect(q('[data-testid="comment-editor"]')).not.toBeNull();
  });

  it('an empty comment cannot be saved', async () => {
    const cb = show();
    await click(q('[data-testid="comment-placeholder"]'));
    expect(must(q<HTMLButtonElement>('[data-testid="post-comment"]')).disabled).toBe(true);
    await click(q('[data-testid="submit-Add a comment"]'));
    expect(cb.onAddComment).not.toHaveBeenCalled();
  });

  it('only your own comments have Edit; editing saves the new text', async () => {
    const cb = show({ comments: [comment('1'), comment('2', { author: 'Zed', authorInitials: 'ZZ' })] });
    expect(qa('[data-testid="edit-comment"]')).toHaveLength(1);
    await click(q('[data-testid="edit-comment"]'));
    const editor = must(q('[data-testid="comment-editor"]'));
    expect(must(q<HTMLInputElement>('input[aria-label="Edit comment"]', editor)).value).toBe('<p>c-1</p>');
    await click(q('[data-testid="save-comment-edit"]'));
    expect(cb.onEditComment).toHaveBeenCalledWith('1', '<p>c-1</p>', []);
    expect(q('[data-testid="comment-editor"]')).toBeNull();
  });

  it('cancelling an edit leaves the comment unchanged', async () => {
    const cb = show({ comments: [comment('1', { updatedAt: new Date('2026-11-04T09:00:00') })] });
    expect(document.body.textContent).toContain('(edited)');
    await click(q('[data-testid="edit-comment"]'));
    await click(byText('button', 'Cancel', must(q('[data-testid="comment-editor"]'))));
    expect(cb.onEditComment).not.toHaveBeenCalled();
    expect(q('[data-testid="comment-body"]')).not.toBeNull();
  });

  it('without an edit handler no comment can be edited', () => {
    show({ comments: [comment('1')], onEditComment: undefined });
    expect(q('[data-testid="edit-comment"]')).toBeNull();
  });
});
