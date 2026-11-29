import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Editor } from '@tiptap/core';
import type { Attachment } from '../../../types/issue';
import { useEditorFiles } from './useEditorFiles';
import { editorExtensions } from './editorExtensions';
import { currentRequest, finish } from '../dialogStore';
import { cleanup, mount, wait } from '../../../test/render';
import { must } from '../../../utils/must';
import { MAX_EMBED_BYTES } from '../../../utils/attachments';

const edition = vi.hoisted(() => ({ hosted: false }));
vi.mock('../../../utils/edition', () => ({ isHosted: () => edition.hosted }));

type Files = ReturnType<typeof useEditorFiles>;
const held: { files?: Files } = {};
const keep = (f: Files) => { held.files = f; };
const files = () => must(held.files);
function Probe({ attachments, onChange }: { attachments: Attachment[]; onChange?: (a: Attachment[]) => void }) {
  keep(useEditorFiles(attachments, onChange));
  return null;
}
let editor: Editor;
const existing: Attachment = { id: 'old', name: 'old.pdf', size: 1, type: 'application/pdf', createdAt: new Date(0), dataUrl: 'data:application/pdf;base64,AA' };
const item = (over: Partial<Attachment>): Attachment => ({ id: 'n1', name: 'new.pdf', size: 5, type: 'application/pdf', createdAt: new Date(0), dataUrl: 'data:application/pdf;base64,AA', ...over });
const dismiss = async () => { await act(async () => { finish(must(currentRequest()), true); await wait(0); }); };

beforeEach(() => { edition.hosted = false; editor = new Editor({ extensions: editorExtensions(''), content: '<p></p>' }); });
afterEach(async () => { while (currentRequest()) await dismiss(); cleanup(); editor.destroy(); });

describe('useEditorFiles', () => {
  it('puts attachments into the text and adds them to the ticket after the ones it has', async () => {
    const onChange = vi.fn();
    mount(<Probe attachments={[existing]} onChange={onChange} />);
    await act(async () => { await files().insertAttachments([item({ url: 'https://example.com', name: 'Spec', dataUrl: undefined })], editor); });
    expect(editor.getHTML()).toContain('href="https://example.com"');
    expect(onChange).toHaveBeenCalledWith([existing, expect.objectContaining({ id: 'n1' })]);
    expect(currentRequest()).toBeUndefined();
  });

  it('does nothing for an empty list or no editor', async () => {
    const onChange = vi.fn();
    mount(<Probe attachments={[]} onChange={onChange} />);
    await act(async () => { await files().insertAttachments([], editor); await files().insertAttachments([item({})], null); await files().addFiles([], editor); });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('warns when a file is too big to be stored, naming it, and still keeps its name in the text', async () => {
    const onChange = vi.fn();
    mount(<Probe attachments={[]} onChange={onChange} />);
    const big = item({ name: 'huge.zip', dataUrl: undefined, size: MAX_EMBED_BYTES + 1 });
    await act(async () => { void files().insertAttachments([big], editor); await wait(0); });
    expect(currentRequest()).toMatchObject({ title: 'File not stored' });
    expect(String((currentRequest() as { message: string }).message)).toContain('huge.zip is bigger than 2 MB');
    expect(editor.getHTML()).toContain('#attachment-n1');
    await dismiss();
    expect(onChange).toHaveBeenCalled();
  });

  it('reads dropped files, gives each its own name and adds them', async () => {
    const onChange = vi.fn();
    mount(<Probe attachments={[]} onChange={onChange} />);
    await act(async () => { await files().addFiles([new File(['abc'], 'notes.txt', { type: 'text/plain' })], editor); });
    const added = (onChange.mock.calls[0][0] as Attachment[])[0];
    expect(added.name).toBe('notes.txt');
    expect(editor.getHTML()).toContain('notes.txt');
  });

  it('refuses files in the hosted edition and says where to add them', async () => {
    edition.hosted = true;
    const onChange = vi.fn();
    mount(<Probe attachments={[]} onChange={onChange} />);
    await act(async () => { void files().addFiles([new File(['x'], 'a.txt')], editor); await wait(0); });
    expect(currentRequest()).toMatchObject({ title: 'Add files as attachments' });
    expect(onChange).not.toHaveBeenCalled();
    await dismiss();
  });
});
