import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { byText, cleanup, click, mount, q, qa, settle } from '../../test/render';
import { setActiveOrg } from '../../utils/hostedOrg';
import { HostedAttachments } from './HostedAttachments';
import { must } from '../../utils/must';
import { resetUploadQueue } from '../../services/uploadQueue';
import { clearToasts } from '../common/toastStore';

const api = vi.hoisted(() => ({ listAttachments: vi.fn(), uploadAttachment: vi.fn(), downloadAddress: vi.fn(), deleteAttachment: vi.fn() }));
vi.mock('../../services/attachmentsApi', () => api);

const ok = <T,>(data: T) => ({ ok: true as const, data });
const refused = (message: string, fields?: Record<string, string>) => ({ ok: false as const, status: 400, message, fields });
const file = { id: 'a1', ticketId: 4, name: 'plan.png', size: 2048, type: 'image/png', createdAt: '2026-11-20T10:00:00Z' };

beforeEach(() => { Object.values(api).forEach(f => { f.mockReset(); }); setActiveOrg('org-1'); api.listAttachments.mockResolvedValue(ok([file])); });
afterEach(() => { cleanup(); setActiveOrg(null); resetUploadQueue(); clearToasts(); });

const picker = () => must(q<HTMLInputElement>('input[type="file"]'));
async function choose(...files: File[]) {
  Object.defineProperty(picker(), 'files', { configurable: true, value: files });
  await act(async () => { picker().dispatchEvent(new Event('change', { bubbles: true })); });
  await settle(20);
}

describe('files on a ticket in the hosted edition', () => {
  it('shows a loading state, then the files from the server with their size', async () => {
    api.listAttachments.mockReturnValue(new Promise(() => undefined));
    mount(<HostedAttachments ticketId={4} />);
    expect(q('[aria-label="Loading files"]')).not.toBeNull();
    cleanup();
    api.listAttachments.mockResolvedValue(ok([file]));
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    expect(api.listAttachments).toHaveBeenLastCalledWith('org-1', 4);
    expect(must(q('li')).textContent).toContain('plan.png');
    expect(must(q('li')).textContent).toContain('2.0 KB');
  });

  it('says so when there are no files, and when the list cannot be loaded, with a way to try again', async () => {
    api.listAttachments.mockResolvedValue(ok([]));
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    expect(must(q('[data-testid="hosted-attachments"]')).textContent).toContain('No files yet.');
    cleanup();
    api.listAttachments.mockResolvedValueOnce({ ok: false, status: 0, message: 'Could not reach the server.' }).mockResolvedValue(ok([file]));
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    expect(must(q('[role="alert"]')).textContent).toContain('Could not reach the server.');
    await click(byText('button', 'Try again'));
    await settle(30);
    expect(q('li')).not.toBeNull();
  });

  it('uploads each chosen file to the server, then lists again', async () => {
    api.uploadAttachment.mockResolvedValue(ok(file));
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    const a = new File(['a'], 'a.png', { type: 'image/png' }); const b = new File(['b'], 'b.pdf', { type: 'application/pdf' });
    await choose(a, b);
    expect(api.uploadAttachment.mock.calls.map(c => [c[0], c[1], c[2].name])).toEqual([['org-1', 4, 'a.png'], ['org-1', 4, 'b.pdf']]);
    expect(api.listAttachments.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('shows which file was refused and why, and keeps going with the rest', async () => {
    api.uploadAttachment.mockResolvedValueOnce(refused('Some fields need attention.', { type: 'This kind of file is not allowed.' })).mockResolvedValue(ok(file));
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    await choose(new File(['x'], 'page.html', { type: 'text/html' }), new File(['y'], 'ok.png', { type: 'image/png' }));
    expect(must(q('[role="alert"]')).textContent).toBe('page.html: This kind of file is not allowed.');
    expect(api.uploadAttachment).toHaveBeenCalledTimes(2);
  });

  it('downloads through a fresh short-lived address', async () => {
    api.downloadAddress.mockResolvedValue(ok({ url: 'https://store.example/file?sig=1' }));
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    await click(must(q('[aria-label="Download plan.png"]')));
    expect(api.downloadAddress).toHaveBeenCalledWith('org-1', 'a1');
    expect(assign).toHaveBeenCalledWith('https://store.example/file?sig=1');
    vi.unstubAllGlobals();
  });

  it('removes a file on the server and lists again', async () => {
    api.deleteAttachment.mockResolvedValue(ok(undefined));
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    api.listAttachments.mockResolvedValue(ok([]));
    await click(must(q('[aria-label="Remove plan.png"]')));
    await settle(30);
    expect(api.deleteAttachment).toHaveBeenCalledWith('org-1', 'a1');
    expect(qa('li')).toHaveLength(0);
  });

  it('keeps no file in the ticket or the browser: the list comes only from the server', async () => {
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    expect(localStorage.length).toBe(0);
    expect(q('img')).toBeNull();
  });

  it('asks for a sign-in instead of calling the server when there is no organisation', async () => {
    setActiveOrg(null);
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    expect(must(q('[role="alert"]')).textContent).toContain('not signed in');
    expect(api.listAttachments).not.toHaveBeenCalled();
  });
});

describe('files on a ticket when the server says no', () => {
  it('shows the message and does not leave the page when no download address can be made', async () => {
    api.downloadAddress.mockResolvedValue(refused('That file is no longer there.'));
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    await click(must(q('[aria-label="Download plan.png"]')));
    expect(must(q('[role="alert"]')).textContent).toBe('That file is no longer there.');
    expect(assign).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('shows the message and keeps the file listed when it cannot be removed', async () => {
    api.deleteAttachment.mockResolvedValue(refused('You can only view this space.'));
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    await click(must(q('[aria-label="Remove plan.png"]')));
    await settle(30);
    expect(must(q('[role="alert"]')).textContent).toBe('You can only view this space.');
    expect(qa('li')).toHaveLength(1);
    expect(api.listAttachments).toHaveBeenCalledTimes(1);
  });

  it('shows the server answer for a file that is too large, falling back to the general message when no field is named', async () => {
    api.uploadAttachment
      .mockResolvedValueOnce(refused('Some fields need attention.', { size: 'This file is over 25 MB.' }))
      .mockResolvedValueOnce({ ok: false as const, status: 0, message: 'Could not reach the server.' });
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    await choose(new File(['x'], 'big.zip'));
    expect(must(q('[role="alert"]')).textContent).toBe('big.zip: This file is over 25 MB.');
    await choose(new File(['y'], 'next.zip'));
    expect(qa('[role="alert"]').map(a => a.textContent)).toEqual(['big.zip: This file is over 25 MB.', 'next.zip: Could not reach the server.']);
  });

  it('does nothing when the file picker is closed without a choice', async () => {
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    await choose();
    expect(api.uploadAttachment).not.toHaveBeenCalled();
    expect(q('[role="alert"]')).toBeNull();
    expect(api.listAttachments).toHaveBeenCalledTimes(1);
  });

  it('shows an empty file as 0 B rather than hiding its size', async () => {
    api.listAttachments.mockResolvedValue(ok([{ ...file, size: 0 }]));
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    expect(must(q('li')).textContent).toContain('0 B');
  });

  it('keeps a refused upload on the list with Retry and Dismiss while the next one goes on', async () => {
    api.uploadAttachment.mockResolvedValueOnce(refused('Some fields need attention.', { type: 'Not allowed.' })).mockResolvedValue(ok(file));
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    await choose(new File(['x'], 'bad.html'));
    expect(must(q('[role="alert"]')).textContent).toBe('bad.html: Not allowed.');
    await choose(new File(['y'], 'good.png'));
    expect(q('button[aria-label="Retry bad.html"]')).not.toBeNull();
    await click(must(q('button[aria-label="Dismiss bad.html"]')));
    expect(q('[role="alert"]')).toBeNull();
  });
});

describe('files being checked for malware', () => {
  const row = (id: string, name: string, status?: string) => ({ ...file, id, name, status });

  it('shows each state of a stored file: checking bar, Download only when clean, Remove when blocked or not checkable', async () => {
    api.listAttachments.mockResolvedValue(ok([row('c', 'clean.pdf', 'clean'), row('s', 'logs.zip', 'scanning'), row('b', 'setup.zip', 'blocked'), row('f', 'big.zip', 'scan_failed')]));
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    expect(must(q('[role="progressbar"]')).getAttribute('aria-label')).toBe('Checking for malware: logs.zip');
    expect(q('[role="progressbar"]')?.hasAttribute('aria-valuenow')).toBe(false);
    expect(q('button[aria-label="Download clean.pdf"]')).not.toBeNull();
    for (const name of ['logs.zip', 'setup.zip', 'big.zip']) expect(q(`button[aria-label="Download ${name}"]`)).toBeNull();
    expect(document.body.textContent).toContain('Blocked: malware found');
    expect(document.body.textContent).toContain('Could not be checked');
    expect(q('button[aria-label="Remove setup.zip"]')).not.toBeNull();
    expect(q('button[aria-label="Remove big.zip"]')).not.toBeNull();
    expect(q('button[aria-label="Remove logs.zip"]')).toBeNull();
  });

  it('shows a file in a real percentage bar while it uploads, and it carries on with no ticket open', async () => {
    let report: (percent: number) => void = () => undefined;
    api.listAttachments.mockResolvedValue(ok([]));
    api.uploadAttachment.mockImplementation((_o: string, _t: number, _f: File, onProgress: (p: number) => void) => { report = onProgress; return new Promise(() => undefined); });
    const view = mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    await choose(new File(['x'], 'design.pdf'));
    await act(async () => { report(64); });
    const bar = must(q('[role="progressbar"]'));
    expect(bar.getAttribute('aria-valuenow')).toBe('64');
    expect(document.body.textContent).toContain('Uploading 64%');
    view.unmount();
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    expect(must(q('[role="progressbar"]')).getAttribute('aria-valuenow')).toBe('64');
  });

  it('retries a failed upload from its row', async () => {
    api.listAttachments.mockResolvedValue(ok([]));
    api.uploadAttachment.mockResolvedValueOnce(refused('Some fields need attention.', { size: 'Too big.' })).mockResolvedValue(ok({ ...file, status: 'clean' }));
    mount(<HostedAttachments ticketId={4} />);
    await settle(30);
    await choose(new File(['x'], 'a.zip'));
    await click(must(q('button[aria-label="Retry a.zip"]')));
    await settle(20);
    expect(api.uploadAttachment).toHaveBeenCalledTimes(2);
    expect(q('[role="alert"]')).toBeNull();
  });
});
