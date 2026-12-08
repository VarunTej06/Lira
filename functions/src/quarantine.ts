export const SOURCE_CONTAINER = 'attachments';
export const QUARANTINE_CONTAINER = 'quarantine';

interface CopyPoller {
  poll(): Promise<unknown>;
  isDone(): boolean;
  getResult(): { copyStatus?: string } | undefined;
}

/** The few blob operations we use; the real BlobClient fits, and tests pass a fake. */
export interface BlobOps {
  url: string;
  exists(): Promise<boolean>;
  beginCopyFromURL(source: string): Promise<CopyPoller>;
  deleteIfExists(options: { deleteSnapshots: 'include' }): Promise<unknown>;
}

export type BlobFactory = (container: string, path: string) => BlobOps;
export interface QuarantineOptions { pollMs: number; maxPolls: number }
export const DEFAULT_QUARANTINE: QuarantineOptions = { pollMs: 1000, maxPolls: 60 };

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

async function waitForCopy(poller: CopyPoller, options: QuarantineOptions): Promise<void> {
  for (let i = 0; i < options.maxPolls && !poller.isDone(); i++) {
    await sleep(options.pollMs);
    await poller.poll();
  }
  const status = poller.isDone() ? poller.getResult()?.copyStatus : 'pending';
  if (status !== 'success') throw new Error(`Quarantine copy did not finish (status: ${status ?? 'unknown'})`);
}

/**
 * Moves the blob to the quarantine container at the same path. Safe to run again after a partial failure:
 * a missing source means an earlier delivery already moved it (or it never existed).
 */
export async function quarantineBlob(open: BlobFactory, path: string, options: QuarantineOptions = DEFAULT_QUARANTINE): Promise<'moved' | 'already-moved' | 'missing'> {
  const source = open(SOURCE_CONTAINER, path);
  const target = open(QUARANTINE_CONTAINER, path);
  if (!(await source.exists())) return (await target.exists()) ? 'already-moved' : 'missing';
  await waitForCopy(await target.beginCopyFromURL(source.url), options);
  await source.deleteIfExists({ deleteSnapshots: 'include' });
  return 'moved';
}
