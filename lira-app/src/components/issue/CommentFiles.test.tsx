import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { cleanup, click, mount, q, qa, settle } from '../../test/render';
import { setActiveOrg } from '../../utils/hostedOrg';
import { must } from '../../utils/must';
import type { Attachment } from '../../types/issue';
import { CommentFiles } from './CommentFiles';
import type { ServerAttachment } from '../../services/attachmentsApi';
import { applyRows, resetUploadQueue } from '../../services/uploadQueue';
import { clearToasts } from '../common/toastStore';

vi.mock('../../services/attachmentsApi', () => ({ uploadAttachment: vi.fn(), listAttachments: vi.fn() }));

const dl = vi.hoisted(() => ({ startDownload: vi.fn() }));
vi.mock('../../services/fileDownload', () => dl);

const file: Attachment = { id: 'a1', name: 'plan.png', size: 2048, type: 'image/png', createdAt: new Date() };
beforeEach(() => { dl.startDownload.mockReset(); setActiveOrg('org-1'); });
afterEach(() => { cleanup(); setActiveOrg(null); resetUploadQueue(); clearToasts(); });

describe('files on a comment in the hosted edition', () => {
  it('lists the files with their size and downloads one through the server', async () => {
    dl.startDownload.mockResolvedValue('');
    mount(<CommentFiles files={[file]} />);
    expect(must(q('li')).textContent).toContain('2.0 KB');
    await click(must(q('[aria-label="Download plan.png"]')));
    expect(dl.startDownload).toHaveBeenCalledWith('org-1', 'a1');
    expect(q('[role="alert"]')).toBeNull();
  });

  it('shows why a download could not start', async () => {
    dl.startDownload.mockResolvedValue('That file is no longer there.');
    mount(<CommentFiles files={[file]} />);
    await click(must(q('[aria-label="Download plan.png"]')));
    expect(must(q('[role="alert"]')).textContent).toBe('That file is no longer there.');
  });

  it('with no organisation it asks for a sign-in instead of calling the server', async () => {
    setActiveOrg(null);
    mount(<CommentFiles files={[file]} />);
    await click(must(q('[aria-label="Download plan.png"]')));
    expect(must(q('[role="alert"]')).textContent).toContain('not signed in');
    expect(dl.startDownload).not.toHaveBeenCalled();
  });

  it('shows nothing for a comment with no files that cannot be edited', () => {
    mount(<CommentFiles files={[]} />);
    expect(q('[data-testid="comment-files"]')).toBeNull();
  });

  it('adds picked files to the list, without reading them, and removes one on request', async () => {
    const onChange = vi.fn();
    mount(<CommentFiles files={[file]} onChange={onChange} />);
    const input = must(q<HTMLInputElement>('input[type="file"]'));
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['x'], 'new.pdf', { type: 'application/pdf' })] });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    await settle(5);
    const next = onChange.mock.calls[0][0] as Attachment[];
    expect(next.map(f => f.name)).toEqual(['plan.png', 'new.pdf']);
    expect(next[1].dataUrl).toBeUndefined();
    await click(must(q('[aria-label="Remove plan.png"]')));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('does nothing when the file picker is closed without a choice', async () => {
    const onChange = vi.fn();
    mount(<CommentFiles files={[]} onChange={onChange} />);
    const input = must(q<HTMLInputElement>('input[type="file"]'));
    Object.defineProperty(input, 'files', { configurable: true, value: [] });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(onChange).not.toHaveBeenCalled();
    expect(qa('li')).toHaveLength(0);
  });
});

describe('the state of a comment file that is being checked', () => {
  const server = (status: ServerAttachment['status']) => ({ id: 'a1', ticketId: 4, name: 'plan.png', size: 2048, type: 'image/png', createdAt: '2026-12-08T10:00:00Z', status });

  it('shows Checking for malware and no Download while the server checks it', () => {
    act(() => { applyRows('org-1', 4, [server('scanning')]); });
    mount(<CommentFiles files={[file]} />);
    expect(must(q('[role="status"]')).textContent).toBe('Checking for malware…');
    expect(q('[aria-label="Download plan.png"]')).toBeNull();
  });

  it('shows a blocked file as blocked with no Download, and brings Download back once it is clean', () => {
    act(() => { applyRows('org-1', 4, [server('scanning')]); applyRows('org-1', 4, [server('blocked')]); });
    mount(<CommentFiles files={[file]} />);
    expect(must(q('li')).textContent).toContain('Blocked: malware found');
    expect(q('[aria-label="Download plan.png"]')).toBeNull();
    cleanup();
    resetUploadQueue();
    act(() => { applyRows('org-1', 4, [server('scanning')]); applyRows('org-1', 4, [server('clean')]); });
    mount(<CommentFiles files={[file]} />);
    expect(q('[aria-label="Download plan.png"]')).not.toBeNull();
  });
});
