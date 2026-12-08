import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIVE_EVENT } from './hostedLive';
import { CHECK_LIMIT_MS, LATE_LIMIT_MS, POLL_MS, applyRows, dismissUpload, enqueueUpload, forgetAttachment, resetUploadQueue, retryUpload, snapshot } from './uploadQueue';
import { clearToasts, snapshot as toasts } from '../components/common/toastStore';
import type { ServerAttachment } from './attachmentsApi';
import { must } from '../utils/must';

const api = vi.hoisted(() => ({ uploadAttachment: vi.fn(), listAttachments: vi.fn() }));
vi.mock('./attachmentsApi', () => api);
vi.mock('./hostedLive', () => ({ LIVE_EVENT: 'lira-live-change' }));

const row = (id: string, status: ServerAttachment['status'], name = `${id}.pdf`) => ({ id, ticketId: 4, name, size: 10, type: 'application/pdf', createdAt: '2026-12-08T10:00:00Z', status });
const stored = (id: string, status: ServerAttachment['status'] = 'scanning') => ({ ok: true as const, data: row(id, status) });
const refused = { ok: false as const, status: 400, message: 'Some fields need attention.', fields: { size: 'This file is over 25 MB.' } };
const file = (name: string) => new File(['x'], name);
const phases = () => snapshot().map(i => [i.name, i.phase]);

beforeEach(() => { vi.useFakeTimers(); api.uploadAttachment.mockReset(); api.listAttachments.mockReset(); });
afterEach(() => { resetUploadQueue(); clearToasts(); vi.useRealTimers(); });

describe('sending files', () => {
  it('adds a file as uploading at once, shows its real percentage, then moves it to checking with the server id', async () => {
    let report: (p: number) => void = () => undefined;
    let finish: (r: unknown) => void = () => undefined;
    api.uploadAttachment.mockImplementation((_o, _t, _f, onProgress) => { report = onProgress; return new Promise(r => { finish = r; }); });
    const { done } = enqueueUpload('o', 4, file('a.pdf'), 'draft-1');
    expect(snapshot()[0]).toMatchObject({ name: 'a.pdf', phase: 'uploading', percent: 0, clientId: 'draft-1', ticketId: 4 });
    report(40);
    expect(snapshot()[0].percent).toBe(40);
    finish(stored('s1'));
    await done;
    expect(snapshot()[0]).toMatchObject({ phase: 'checking', attachmentId: 's1' });
  });

  it('runs several uploads at once and a failure of one does not stop the others', async () => {
    api.uploadAttachment.mockImplementation(async (_o, _t, f: File) => (f.name === 'bad.zip' ? refused : stored(f.name, 'clean')));
    await Promise.all(['a.pdf', 'bad.zip', 'c.pdf'].map(n => enqueueUpload('o', 4, file(n)).done));
    expect(phases()).toEqual([['a.pdf', 'clean'], ['bad.zip', 'upload_failed'], ['c.pdf', 'clean']]);
    expect(api.uploadAttachment).toHaveBeenCalledTimes(3);
  });

  it('keeps the reason of a refused upload and offers a retry that sends the same file again', async () => {
    api.uploadAttachment.mockResolvedValueOnce(refused).mockResolvedValueOnce(stored('s2', 'clean'));
    const { id, done } = enqueueUpload('o', 4, file('big.zip'));
    await done;
    expect(snapshot()[0]).toMatchObject({ phase: 'upload_failed', message: 'big.zip: This file is over 25 MB.' });
    retryUpload(id);
    await vi.advanceTimersByTimeAsync(0);
    expect(snapshot()[0]).toMatchObject({ phase: 'clean', attachmentId: 's2', message: undefined });
    expect(api.uploadAttachment.mock.calls[1][2]).toBe(api.uploadAttachment.mock.calls[0][2]);
  });

  it('ignores a retry for a file that has not failed or is not there', async () => {
    api.uploadAttachment.mockResolvedValue(stored('s1', 'clean'));
    const { id, done } = enqueueUpload('o', 4, file('a.pdf'));
    await done;
    retryUpload(id);
    retryUpload('nope');
    expect(api.uploadAttachment).toHaveBeenCalledTimes(1);
  });

  it('can drop a failed upload and a removed file', async () => {
    api.uploadAttachment.mockResolvedValueOnce(refused).mockResolvedValueOnce(stored('s1', 'clean'));
    const failed = enqueueUpload('o', 4, file('a.zip'));
    await failed.done;
    await enqueueUpload('o', 4, file('b.pdf')).done;
    dismissUpload(failed.id);
    expect(phases()).toEqual([['b.pdf', 'clean']]);
    forgetAttachment('s1');
    expect(snapshot()).toHaveLength(0);
  });
});

describe('popups when the check ends', () => {
  it('says a clean file was uploaded, with a way to view the ticket', async () => {
    api.uploadAttachment.mockResolvedValue(stored('s1', 'clean'));
    await enqueueUpload('o', 4, file('notes.docx')).done;
    expect(toasts()).toMatchObject([{ kind: 'success', text: 'notes.docx uploaded', view: { ticketId: 4 } }]);
  });

  it('raises a malware alert that is not added, and a could-not-check warning', async () => {
    api.uploadAttachment.mockResolvedValueOnce(stored('s1', 'blocked')).mockResolvedValueOnce(stored('s2', 'scan_failed'));
    await enqueueUpload('o', 4, file('setup.zip')).done;
    await enqueueUpload('o', 4, file('logs.zip')).done;
    expect(toasts()).toMatchObject([{ kind: 'danger', text: 'Malware detected in setup.zip', detail: 'It was not added.' }, { kind: 'warning', text: 'logs.zip could not be checked' }]);
  });

  it('says nothing for a failed upload (its row shows Retry) or while a file is still being checked', async () => {
    api.uploadAttachment.mockResolvedValueOnce(refused).mockResolvedValueOnce(stored('s1'));
    await enqueueUpload('o', 4, file('a.zip')).done;
    await enqueueUpload('o', 4, file('b.pdf')).done;
    expect(toasts()).toHaveLength(0);
  });
});

describe('waiting for the check', () => {
  const startChecking = async () => { api.uploadAttachment.mockResolvedValue(stored('s1')); await enqueueUpload('o', 4, file('a.pdf')).done; };

  it('asks the ticket\'s list every 5 seconds and settles the file when the server says so', async () => {
    await startChecking();
    api.listAttachments.mockResolvedValueOnce({ ok: true, data: [row('s1', 'scanning')] }).mockResolvedValue({ ok: true, data: [row('s1', 'clean')] });
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(snapshot()[0].phase).toBe('checking');
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(snapshot()[0].phase).toBe('clean');
    expect(api.listAttachments).toHaveBeenCalledWith('o', 4);
    expect(toasts()[0].text).toBe('a.pdf uploaded');
  });

  it('stops polling once nothing is being checked', async () => {
    await startChecking();
    api.listAttachments.mockResolvedValue({ ok: true, data: [row('s1', 'blocked')] });
    await vi.advanceTimersByTimeAsync(POLL_MS);
    const calls = api.listAttachments.mock.calls.length;
    await vi.advanceTimersByTimeAsync(POLL_MS * 5);
    expect(api.listAttachments).toHaveBeenCalledTimes(calls);
    expect(toasts()[0].kind).toBe('danger');
  });

  it('asks at once when the server says a file changed, without waiting for the poll', async () => {
    await startChecking();
    api.listAttachments.mockResolvedValue({ ok: true, data: [row('s1', 'clean')] });
    window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: 'attachment' }));
    window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: 'ticket' }));
    await vi.advanceTimersByTimeAsync(0);
    expect(snapshot()[0].phase).toBe('clean');
    expect(api.listAttachments).toHaveBeenCalledTimes(1);
  });

  it('polls every 5 seconds, not every 10', () => {
    expect(POLL_MS).toBe(5_000);
  });

  it('gives up 60 seconds after the file reached checking, not before, and says it could not be checked', async () => {
    await startChecking();
    api.listAttachments.mockResolvedValue({ ok: true, data: [row('s1', 'scanning')] });
    expect(CHECK_LIMIT_MS).toBe(60_000);
    await vi.advanceTimersByTimeAsync(CHECK_LIMIT_MS - POLL_MS);
    expect(snapshot()[0].phase).toBe('checking');
    expect(toasts()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2 * POLL_MS);
    expect(snapshot()[0].phase).toBe('scan_failed');
    expect(toasts().map(t => t.text)).toEqual(['a.pdf could not be checked']);
    const calls = api.listAttachments.mock.calls.length;
    await vi.advanceTimersByTimeAsync(POLL_MS * 3);
    expect(api.listAttachments).toHaveBeenCalledTimes(calls);
  });

  describe('a late result after giving up', () => {
    const giveUp = async () => {
      await startChecking();
      api.listAttachments.mockResolvedValue({ ok: true, data: [row('s1', 'scanning')] });
      await vi.advanceTimersByTimeAsync(CHECK_LIMIT_MS + POLL_MS);
      expect(snapshot()[0].phase).toBe('scan_failed');
      api.listAttachments.mockClear();
    };
    const tell = () => window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: 'attachment' }));

    it('moves to clean with the uploaded popup when the server later says clean, without any polling', async () => {
      await giveUp();
      await vi.advanceTimersByTimeAsync(POLL_MS * 6);
      expect(api.listAttachments).not.toHaveBeenCalled();
      api.listAttachments.mockResolvedValue({ ok: true, data: [row('s1', 'clean')] });
      tell();
      await vi.advanceTimersByTimeAsync(0);
      expect(snapshot()[0].phase).toBe('clean');
      expect(toasts().map(t => t.text)).toEqual(['a.pdf could not be checked', 'a.pdf uploaded']);
    });

    it('moves to blocked with the malware popup when the server later says blocked', async () => {
      await giveUp();
      api.listAttachments.mockResolvedValue({ ok: true, data: [row('s1', 'blocked')] });
      tell();
      await vi.advanceTimersByTimeAsync(0);
      expect(snapshot()[0].phase).toBe('blocked');
      expect(toasts().at(-1)).toMatchObject({ kind: 'danger', text: 'Malware detected in a.pdf' });
    });

    it('error: stays could-not-be-checked when the server still says so, or the list cannot be read', async () => {
      await giveUp();
      api.listAttachments.mockResolvedValueOnce({ ok: false, status: 0, message: 'offline' }).mockResolvedValue({ ok: true, data: [row('s1', 'scan_failed')] });
      tell();
      await vi.advanceTimersByTimeAsync(0);
      tell();
      await vi.advanceTimersByTimeAsync(0);
      expect(snapshot()[0].phase).toBe('scan_failed');
      expect(toasts()).toHaveLength(1);
    });

    it('stops listening when the person dismisses the file, and after 10 minutes', async () => {
      await giveUp();
      forgetAttachment('s1');
      tell();
      await vi.advanceTimersByTimeAsync(0);
      expect(api.listAttachments).not.toHaveBeenCalled();
      resetUploadQueue();
      clearToasts();
      await giveUp();
      await vi.advanceTimersByTimeAsync(LATE_LIMIT_MS + 1000);
      tell();
      await vi.advanceTimersByTimeAsync(0);
      expect(api.listAttachments).not.toHaveBeenCalled();
      expect(snapshot()[0].phase).toBe('scan_failed');
    });
  });

  it('keeps waiting when the list cannot be read, and drops a file that is gone from the server', async () => {
    await startChecking();
    api.listAttachments.mockResolvedValueOnce({ ok: false, status: 0, message: 'offline' }).mockResolvedValue({ ok: true, data: [] });
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(snapshot()[0].phase).toBe('checking');
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(snapshot()).toHaveLength(0);
  });

  it('does not start a second check while one is still running', async () => {
    await startChecking();
    let answer: (r: unknown) => void = () => undefined;
    api.listAttachments.mockImplementation(() => new Promise(r => { answer = r; }));
    await vi.advanceTimersByTimeAsync(POLL_MS * 3);
    expect(api.listAttachments).toHaveBeenCalledTimes(1);
    answer({ ok: true, data: [row('s1', 'clean')] });
    await vi.advanceTimersByTimeAsync(0);
    expect(snapshot()[0].phase).toBe('clean');
  });
});

describe('files already being checked when a ticket opens', () => {
  it('watches them quietly: they settle, with no popup for a file someone else sent', async () => {
    applyRows('o', 4, [row('x1', 'scanning'), row('x2', 'clean')]);
    expect(phases()).toEqual([['x1.pdf', 'checking']]);
    expect(must(snapshot()[0]).quiet).toBe(true);
    applyRows('o', 4, [row('x1', 'clean')]);
    expect(snapshot()[0].phase).toBe('clean');
    expect(toasts()).toHaveLength(0);
  });

  it('does not add a file twice when the list is read again', () => {
    applyRows('o', 4, [row('x1', 'scanning')]);
    applyRows('o', 4, [row('x1', 'scanning')]);
    expect(snapshot()).toHaveLength(1);
  });
});
