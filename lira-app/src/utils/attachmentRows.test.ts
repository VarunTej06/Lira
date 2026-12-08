import { describe, expect, it } from 'vitest';
import { chipState, rowsFor } from './attachmentRows';
import type { ServerAttachment } from '../services/attachmentsApi';
import type { UploadItem } from '../services/uploadQueue';

const server = (id: string, status?: ServerAttachment['status']): ServerAttachment => ({ id, ticketId: 4, name: `${id}.pdf`, size: 5, type: '', createdAt: '', status });
const item = (over: Partial<UploadItem>): UploadItem => ({ id: 'u1', orgId: 'o', ticketId: 4, name: 'new.pdf', size: 9, phase: 'uploading', percent: 30, ...over });

describe('the rows of the attachments panel', () => {
  it('puts files still on their way first, then the server list with each file\'s status', () => {
    const rows = rowsFor([server('a', 'clean'), server('b', 'scanning'), server('c')], [item({})], 4);
    expect(rows.map(r => [r.name, r.phase, r.percent])).toEqual([['new.pdf', 'uploading', 30], ['a.pdf', 'clean', 100], ['b.pdf', 'checking', 100], ['c.pdf', 'clean', 100]]);
  });

  it('does not show a file twice once the list has it, and ignores other tickets\' uploads', () => {
    const rows = rowsFor([server('a', 'clean')], [item({ attachmentId: 'a', phase: 'clean' }), item({ id: 'u2', ticketId: 9 })], 4);
    expect(rows.map(r => r.key)).toEqual(['a']);
  });

  it('keeps a file that was stored a moment ago before the list is read again, and a failed one with its reason', () => {
    const rows = rowsFor([], [item({ attachmentId: 's1', phase: 'checking' }), item({ id: 'u2', phase: 'upload_failed', message: 'x: too big' })], 4);
    expect(rows.map(r => [r.phase, r.attachmentId, r.queueId, r.message])).toEqual([['checking', 's1', 'u1', undefined], ['upload_failed', undefined, 'u2', 'x: too big']]);
  });
});

describe('the chip of a comment file', () => {
  it('finds the file by its draft id or its server id, and knows nothing of a file this tab did not send', () => {
    const queue = [item({ clientId: 'draft', attachmentId: 's1', phase: 'checking', percent: 100 })];
    expect(chipState('draft', queue)).toEqual({ phase: 'checking', percent: 100 });
    expect(chipState('s1', queue)).toEqual({ phase: 'checking', percent: 100 });
    expect(chipState('other', queue)).toBeUndefined();
  });
});
