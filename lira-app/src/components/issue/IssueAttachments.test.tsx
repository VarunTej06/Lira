import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { cleanup, click, mount, q, qa, wait } from '../../test/render';
import { must } from '../../utils/must';
import type { Attachment } from '../../types/issue';

const alertDialog = vi.fn((...args: unknown[]) => Promise.resolve(args.length));
vi.mock('../common/dialogStore', () => ({ alertDialog: (o: unknown) => alertDialog(o) }));
vi.mock('./AttachPicker', () => ({
  AttachPicker: ({ open, onAdd }: { open: boolean; onAdd: (a: Attachment[]) => void }) => (open ? (
    <div data-testid="picker">
      <button type="button" data-testid="picker-add" onClick={() => onAdd([{ id: 'p1', name: 'spec.pdf', size: 10, type: 'application/pdf', createdAt: new Date(), url: 'https://example.com/spec', source: 'link' }])}>add</button>
    </div>
  ) : null),
}));

import { IssueAttachments } from './IssueAttachments';

afterEach(() => { cleanup(); alertDialog.mockClear(); });

const att = (id: string, over: Partial<Attachment> = {}): Attachment => ({ id, name: `${id}.txt`, size: 2048, type: 'text/plain', createdAt: new Date('2026-11-01T09:00:00'), ...over });

describe('IssueAttachments', () => {
  it('lists each attachment with its size, or its source for a link', () => {
    mount(<IssueAttachments attachments={[att('a'), att('b', { url: 'https://example.com/b', source: 'drive' })]} onUpdate={vi.fn()} />);
    expect(document.body.textContent).toContain('a.txt');
    expect(document.body.textContent).toContain('2.0 KB');
    expect(document.body.textContent).toContain('Google Drive');
    expect(must(q<HTMLAnchorElement>('a[title="Open link"]')).href).toBe('https://example.com/b');
  });

  it('shows an image thumbnail with a download link when the file is stored in the ticket', () => {
    mount(<IssueAttachments attachments={[att('pic', { name: 'pic.png', type: 'image/png', dataUrl: 'data:image/png;base64,AAAA' })]} onUpdate={vi.fn()} />);
    expect(must(q<HTMLImageElement>('img[alt="pic.png"]')).src).toContain('data:image/png');
    expect(must(q<HTMLAnchorElement>('a[download]')).getAttribute('download')).toBe('pic.png');
  });

  it('removing keeps the other attachments', async () => {
    const onUpdate = vi.fn();
    mount(<IssueAttachments attachments={[att('a'), att('b')]} onUpdate={onUpdate} />);
    await click(q('button[aria-label="Remove attachment a.txt"]'));
    expect(onUpdate).toHaveBeenCalledWith([expect.objectContaining({ id: 'b' })]);
  });

  it('Add attachment opens the picker and what it returns is appended', async () => {
    const onUpdate = vi.fn();
    mount(<IssueAttachments attachments={[att('a')]} onUpdate={onUpdate} />);
    expect(q('[data-testid="picker"]')).toBeNull();
    await click(qa('button').find(b => b.textContent?.includes('Add attachment')));
    await click(q('[data-testid="picker-add"]'));
    expect(onUpdate).toHaveBeenCalledWith([expect.objectContaining({ id: 'a' }), expect.objectContaining({ id: 'p1' })]);
  });

  it('the drop zone opens the picker too', async () => {
    mount(<IssueAttachments attachments={[]} onUpdate={vi.fn()} />);
    await click(q('[data-drop-zone]'));
    expect(q('[data-testid="picker"]')).not.toBeNull();
  });

  it('lists files added in comments separately, with who added them', () => {
    const file = { attachment: att('c', { name: 'shot.png', type: 'image/png', dataUrl: 'data:image/png;base64,AAAA' }), author: 'AB', at: new Date('2026-11-02T10:00:00') };
    const link = { attachment: att('d', { name: 'doc', url: 'https://example.com/d', source: 'onedrive' }), author: 'CD', at: new Date('2026-11-03T10:00:00') };
    mount(<IssueAttachments attachments={[]} onUpdate={vi.fn()} fromComments={[file, link]} />);
    const box = must(q('[data-testid="comment-attachments"]'));
    expect(box.textContent).toContain('Added in comments');
    expect(box.textContent).toContain('AB');
    expect(q('a[aria-label="Download shot.png"]')).not.toBeNull();
    expect(q('a[aria-label="Open doc"]')).not.toBeNull();
  });

  it('error: dropping files keeps them and says which ones are too big to store', async () => {
    const onUpdate = vi.fn();
    mount(<IssueAttachments attachments={[att('a')]} onUpdate={onUpdate} />);
    const small = new File(['hi'], 'small.txt', { type: 'text/plain' });
    const big = new File(['x'], 'huge.bin');
    Object.defineProperty(big, 'size', { value: 3 * 1024 * 1024 });
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [small, big] } });
    await act(async () => { must(q('[data-drop-zone]')).dispatchEvent(drop); await wait(50); });
    const added = onUpdate.mock.calls[0][0] as Attachment[];
    expect(added.map(a => a.name)).toEqual(['a.txt', 'small.txt', 'huge.bin']);
    expect(added[1].dataUrl).toContain('data:');
    expect(added[2].dataUrl).toBeUndefined();
    expect(alertDialog).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('huge.bin is bigger than 2 MB') }));
  });

  it('edge case: no attachments and none from comments shows no comment box and no list rows', () => {
    mount(<IssueAttachments attachments={[]} onUpdate={vi.fn()} />);
    expect(q('[data-testid="comment-attachments"]')).toBeNull();
    expect(q('button[aria-label^="Remove attachment"]')).toBeNull();
  });

  it('dragging over highlights the zone and leaving clears it', async () => {
    mount(<IssueAttachments attachments={[]} onUpdate={vi.fn()} />);
    const zone = must(q('[data-drop-zone]'));
    await act(async () => { zone.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true })); await wait(0); });
    expect(zone.className).toContain('bg-lira-blue-light');
    await act(async () => { zone.dispatchEvent(new Event('dragleave', { bubbles: true })); await wait(0); });
    expect(zone.className).not.toContain('bg-lira-blue-light');
  });
});
