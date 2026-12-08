import { useEffect, useRef, useState } from 'react';
import { Plus, Upload } from 'lucide-react';
import { startDownload } from '../../services/fileDownload';
import { deleteAttachment, listAttachments, type ServerAttachment } from '../../services/attachmentsApi';
import { applyRows, dismissUpload, enqueueUpload, forgetAttachment, retryUpload } from '../../services/uploadQueue';
import { queueStamp, useUploadQueue } from '../../hooks/useUploadQueue';
import { useLiveCount } from '../../hooks/useLiveCount';
import { rowsFor, type FileRow } from '../../utils/attachmentRows';
import { FileRowItem } from './FileRowItem';
import { activeOrg } from '../../utils/hostedOrg';
import { Skeleton } from '../common/Skeleton';
import { must } from '../../utils/must';
import { reportError } from '../../utils/reportError';

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; files: ServerAttachment[] };

interface HostedFileListProps {
  org: string | null;
  load: Load;
  rows: FileRow[];
  onRetry: () => void;
  actions: { onDownload: (id: string) => void; onRemove: (id: string) => void; onRetry: (queueId: string) => void; onDismiss: (queueId: string) => void };
}

/** The loading, error, empty and ready states of the file list. */
function HostedFileList({ org, load, rows, onRetry, actions }: HostedFileListProps) {
  return (
    <>
      {!org && <p role="alert" className="text-xs text-red-600">You are not signed in to an organisation.</p>}
      {org && load.state === 'loading' && <div role="status" aria-label="Loading files" className="grid grid-cols-2 gap-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>}
      {org && load.state === 'error' && (
        <p role="alert" className="text-xs text-red-600">
          {load.message} <button type="button" onClick={onRetry} className="underline">Try again</button>
        </p>
      )}
      {org && load.state === 'ready' && rows.length === 0 && <p className="text-xs text-lira-muted">No files yet.</p>}
      {org && load.state === 'ready' && rows.length > 0 && (
        <ul className="space-y-2">
          {rows.map(row => <FileRowItem key={row.key} row={row} {...actions} />)}
        </ul>
      )}
    </>
  );
}

/**
 * Hosted edition: the files of one ticket, kept in Blob Storage and listed from the server. It looks like the local list, but a
 * file is sent to storage, never kept inside the ticket or the browser. Links to Drive, OneDrive or Dropbox are not offered here yet.
 */
export function HostedAttachments({ ticketId, refreshKey = '' }: { ticketId: number; refreshKey?: string }) {
  const org = activeOrg();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [problem, setProblem] = useState('');
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const [reloads, setReloads] = useState(0);
  const refresh = () => setReloads(n => n + 1);
  const queue = useUploadQueue();
  const live = useLiveCount('attachment');
  const stamp = queueStamp(queue, ticketId);

  useEffect(() => {
    if (!org) return;
    let current = true;
    void listAttachments(org, ticketId).then(r => {
      if (!current) return;
      if (r.ok) applyRows(org, ticketId, r.data);
      setLoad(r.ok ? { state: 'ready', files: r.data } : { state: 'error', message: r.message });
    }).catch(reportError('list the attachments'));
    return () => { current = false; };
  }, [org, ticketId, reloads, refreshKey, live, stamp]);

  const add = (files: FileList | null) => {
    if (!org || !files?.length) return;
    setProblem('');
    for (const file of Array.from(files)) enqueueUpload(org, ticketId, file);
  };

  const download = async (id: string) => {
    setProblem(await startDownload(must(org), id));
  };

  const remove = async (id: string) => {
    const r = await deleteAttachment(must(org), id);
    if (!r.ok) { setProblem(r.message); return; }
    forgetAttachment(id);
    refresh();
  };

  const rows = load.state === 'ready' ? rowsFor(load.files, queue, ticketId) : [];
  const actions = { onDownload: (id: string) => void download(id).catch(reportError('download a file')), onRemove: (id: string) => void remove(id).catch(reportError('remove a file')), onRetry: retryUpload, onDismiss: dismissUpload };

  return (
    <div className="space-y-3" data-testid="hosted-attachments">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-lira-text">Attachments</h3>
        <button type="button" onClick={() => input.current?.click()} className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-lira-text border border-lira-border rounded-md hover:bg-gray-50 cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> Add attachment
        </button>
        <input ref={input} type="file" multiple hidden aria-label="Choose files" onChange={e => { add(e.target.files); e.target.value = ''; }} />
      </div>

      <button
        type="button"
        onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); add(e.dataTransfer.files); }}
        onClick={() => input.current?.click()}
        className={`w-full border-2 border-dashed rounded-lg p-4 text-center cursor-pointer transition-all ${dragging ? 'border-lira-blue bg-lira-blue-light' : 'border-lira-border hover:border-lira-blue hover:bg-gray-50'}`}
      >
        <Upload className="w-5 h-5 mx-auto mb-2 text-lira-muted" />
        <span className="block text-xs text-lira-muted">Drop files here or <span className="text-lira-blue font-medium">browse</span>. Up to 25 MB each.</span>
      </button>

      {problem && <p role="alert" className="text-xs text-red-600">{problem}</p>}

      <HostedFileList org={org} load={load} rows={rows} onRetry={() => { setLoad({ state: 'loading' }); refresh(); }} actions={actions} />
    </div>
  );
}
