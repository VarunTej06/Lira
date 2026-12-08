import { useSyncExternalStore } from 'react';
import { snapshot, subscribe, type UploadItem } from '../services/uploadQueue';

/** Every file this tab is sending or waiting on the malware check for, across all tickets. It updates as they progress. */
export function useUploadQueue(): readonly UploadItem[] {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Changes whenever a file's phase changes (not its percentage): a list that depends on it loads again when a check ends. */
export const queueStamp = (queue: readonly UploadItem[], ticketId: number): string =>
  queue.filter(i => i.ticketId === ticketId).map(i => `${i.id}:${i.phase}`).join();
