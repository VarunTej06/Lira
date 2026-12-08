import { act, useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, mount } from '../test/render';
import { enqueueUpload, resetUploadQueue } from '../services/uploadQueue';
import { clearToasts } from '../components/common/toastStore';
import { queueStamp, useUploadQueue } from './useUploadQueue';

vi.mock('../services/attachmentsApi', () => ({ uploadAttachment: () => new Promise(() => undefined), listAttachments: vi.fn() }));
vi.mock('../services/hostedLive', () => ({ LIVE_EVENT: 'lira-live-change' }));

afterEach(() => { cleanup(); resetUploadQueue(); clearToasts(); });

const seen: { names?: string[] } = {};
function Probe() {
  const names = useUploadQueue().map(i => i.name);
  useEffect(() => { seen.names = names; });
  return null;
}

describe('useUploadQueue', () => {
  it('follows the queue as files are added and removed', () => {
    mount(<Probe />);
    expect(seen.names).toEqual([]);
    act(() => { enqueueUpload('o', 4, new File(['x'], 'a.pdf')); });
    expect(seen.names).toEqual(['a.pdf']);
    act(() => { resetUploadQueue(); });
    expect(seen.names).toEqual([]);
  });

  it('gives a stamp that names the ticket\'s files and their phase, and is empty for a ticket with none', () => {
    const item = { id: 'u1', orgId: 'o', ticketId: 4, name: 'a', size: 1, phase: 'checking' as const, percent: 100 };
    expect(queueStamp([item, { ...item, id: 'u2', ticketId: 9 }], 4)).toBe('u1:checking');
    expect(queueStamp([item], 7)).toBe('');
  });
});
