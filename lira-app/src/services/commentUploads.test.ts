import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetUploadQueue, snapshot } from './uploadQueue';
import { clearToasts } from '../components/common/toastStore';
import { draftFile, forgetCommentFiles, uploadCommentFiles } from './commentUploads';

const api = vi.hoisted(() => ({ uploadAttachment: vi.fn(), listAttachments: vi.fn() }));
vi.mock('./attachmentsApi', () => api);

const stored = (id: string) => ({ ok: true as const, data: { id, ticketId: 4, name: 'x', size: 1, type: '', createdAt: '2026-12-01T10:00:00Z' } });
beforeEach(() => { api.uploadAttachment.mockReset(); api.listAttachments.mockReset(); });
afterEach(() => { resetUploadQueue(); clearToasts(); });

describe('files waiting to go with a comment', () => {
  it('describes a picked file without reading it', () => {
    const f = draftFile(new File(['abc'], 'a.txt', { type: 'text/plain' }));
    expect(f).toMatchObject({ name: 'a.txt', size: 3, type: 'text/plain' });
    expect(f.dataUrl).toBeUndefined();
  });

  it('uploads new files in order and passes server files through by id', async () => {
    api.uploadAttachment.mockResolvedValue(stored('s1'));
    const fresh = draftFile(new File(['a'], 'a.txt'));
    const kept = { id: 'on-server', name: 'k', size: 1, type: '', createdAt: new Date() };
    expect(await uploadCommentFiles('o', 4, [kept, fresh])).toEqual({ ok: true, data: ['on-server', 's1'] });
    expect(api.uploadAttachment).toHaveBeenCalledTimes(1);
  });

  it('names the file that was refused and stops there', async () => {
    api.uploadAttachment.mockResolvedValue({ ok: false, status: 0, message: 'Could not reach the file storage.' });
    const result = await uploadCommentFiles('o', 4, [draftFile(new File(['a'], 'a.txt')), draftFile(new File(['b'], 'b.txt'))]);
    expect(result).toMatchObject({ ok: false, message: 'a.txt: Could not reach the file storage.' });
    expect(api.uploadAttachment).toHaveBeenCalledTimes(1);
  });

  it('after the comment is saved the file is forgotten, so it is treated as a server file', async () => {
    api.uploadAttachment.mockResolvedValue(stored('s9'));
    const f = draftFile(new File(['a'], 'a.txt'));
    await uploadCommentFiles('o', 4, [f]);
    forgetCommentFiles([f]);
    expect(await uploadCommentFiles('o', 4, [f])).toEqual({ ok: true, data: [f.id] });
  });

  it('sends files through the shared queue, so a comment can be posted while its file is still being checked', async () => {
    api.uploadAttachment.mockResolvedValue({ ...stored('s5'), data: { ...stored('s5').data, status: 'scanning' } });
    const f = draftFile(new File(['a'], 'a.txt'));
    expect(await uploadCommentFiles('o', 4, [f])).toEqual({ ok: true, data: ['s5'] });
    expect(snapshot()).toMatchObject([{ clientId: f.id, attachmentId: 's5', phase: 'checking' }]);
  });

  it('takes a refused file off the queue, since the comment flow reports it itself', async () => {
    api.uploadAttachment.mockResolvedValue({ ok: false, status: 400, message: 'No.' });
    await uploadCommentFiles('o', 4, [draftFile(new File(['a'], 'a.txt'))]);
    expect(snapshot()).toHaveLength(0);
  });
});
