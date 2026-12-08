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

  it('names the first refused file, and every file was tried because they go at the same time', async () => {
    api.uploadAttachment.mockResolvedValue({ ok: false, status: 0, message: 'Could not reach the file storage.' });
    const result = await uploadCommentFiles('o', 4, [draftFile(new File(['a'], 'a.txt')), draftFile(new File(['b'], 'b.txt'))]);
    expect(result).toMatchObject({ ok: false, message: 'a.txt: Could not reach the file storage.' });
    expect(api.uploadAttachment).toHaveBeenCalledTimes(2);
  });

  it('sends the files at the same time, each with its own progress in the queue', async () => {
    const reports: ((p: number) => void)[] = [];
    const finish: ((r: unknown) => void)[] = [];
    api.uploadAttachment.mockImplementation((_o, _t, _f, onProgress) => { reports.push(onProgress); return new Promise(r => { finish.push(r); }); });
    const files = [draftFile(new File(['a'], 'a.txt')), draftFile(new File(['b'], 'b.txt'))];
    const posting = uploadCommentFiles('o', 4, files);
    expect(api.uploadAttachment).toHaveBeenCalledTimes(2); // both in flight before either answered
    reports[0](30);
    reports[1](70);
    expect(snapshot().map(i => [i.name, i.percent])).toEqual([['a.txt', 30], ['b.txt', 70]]);
    finish[1](stored('s2'));
    finish[0](stored('s1'));
    expect(await posting).toEqual({ ok: true, data: ['s1', 's2'] });
  });

  it('error: when one file fails nothing is posted, the person is told which and why, and the other file is not sent again on retry', async () => {
    api.uploadAttachment.mockImplementation(async (_o, _t, f: File) => (f.name === 'bad.zip' ? { ok: false, status: 400, message: 'No.', fields: { size: 'This file is over 25 MB.' } } : stored('good-1')));
    const good = draftFile(new File(['a'], 'good.txt'));
    const bad = draftFile(new File(['b'], 'bad.zip'));
    expect(await uploadCommentFiles('o', 4, [good, bad])).toMatchObject({ ok: false, message: 'bad.zip: This file is over 25 MB.' });
    expect(snapshot().map(i => i.name)).toEqual(['good.txt']); // the failed one is off the queue; the one that arrived stays
    api.uploadAttachment.mockClear();
    api.uploadAttachment.mockResolvedValue(stored('bad-1'));
    expect(await uploadCommentFiles('o', 4, [good, bad])).toEqual({ ok: true, data: ['good-1', 'bad-1'] });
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
