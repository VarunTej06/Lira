import { describe, expect, it, vi } from 'vitest';
import { type BlobFactory, type BlobOps, quarantineBlob } from './quarantine';

const FAST = { pollMs: 0, maxPolls: 3 };

function fakes(sourceExists: boolean, targetExists: boolean, status: string | 'never' = 'success') {
  let done = status !== 'never';
  const poller = { poll: vi.fn(async () => { done = status !== 'never'; }), isDone: () => done, getResult: () => ({ copyStatus: status }) };
  const source: BlobOps = { url: 'https://acct/attachments/p', exists: async () => sourceExists, beginCopyFromURL: vi.fn(), deleteIfExists: vi.fn(async () => ({})) };
  const target: BlobOps = { url: 'https://acct/quarantine/p', exists: async () => targetExists, beginCopyFromURL: vi.fn(async () => poller), deleteIfExists: vi.fn() };
  const open: BlobFactory = container => (container === 'attachments' ? source : target);
  return { open, source, target };
}

describe('quarantineBlob', () => {
  it('copies to quarantine, then deletes the source with its snapshots', async () => {
    const { open, source, target } = fakes(true, false);
    expect(await quarantineBlob(open, 'o/1/a', FAST)).toBe('moved');
    expect(target.beginCopyFromURL).toHaveBeenCalledWith('https://acct/attachments/p');
    expect(source.deleteIfExists).toHaveBeenCalledWith({ deleteSnapshots: 'include' });
  });
  it('is done when an earlier delivery already moved the blob', async () => {
    const { open, source, target } = fakes(false, true);
    expect(await quarantineBlob(open, 'o/1/a', FAST)).toBe('already-moved');
    expect(target.beginCopyFromURL).not.toHaveBeenCalled();
    expect(source.deleteIfExists).not.toHaveBeenCalled();
  });
  it('reports a blob that is nowhere', async () => {
    expect(await quarantineBlob(fakes(false, false).open, 'o/1/a', FAST)).toBe('missing');
  });
  it('throws and keeps the source when the copy fails', async () => {
    const { open, source } = fakes(true, false, 'failed');
    await expect(quarantineBlob(open, 'o/1/a', FAST)).rejects.toThrow(/failed/);
    expect(source.deleteIfExists).not.toHaveBeenCalled();
  });
  it('throws and keeps the source when the copy never finishes', async () => {
    const { open, source } = fakes(true, false, 'never');
    await expect(quarantineBlob(open, 'o/1/a', FAST)).rejects.toThrow(/did not finish/);
    expect(source.deleteIfExists).not.toHaveBeenCalled();
  });
  it('throws when the copy cannot start', async () => {
    const { open, target } = fakes(true, false);
    vi.mocked(target.beginCopyFromURL).mockRejectedValue(new Error('403'));
    await expect(quarantineBlob(open, 'o/1/a', FAST)).rejects.toThrow('403');
  });
});
