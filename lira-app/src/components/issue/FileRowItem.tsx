import { FileText } from 'lucide-react';
import type { FileRow } from '../../utils/attachmentRows';
import { PHASE_LABEL } from '../../utils/attachmentStatus';
import { formatBytes } from '../../utils/attachments';
import { FileProgress } from './FileProgress';

const ACTION = 'px-2 py-0.5 text-2xs font-medium rounded border border-lira-border text-lira-text hover:bg-gray-100 cursor-pointer';

interface FileRowItemProps {
  row: FileRow;
  onDownload: (id: string) => void;
  onRemove: (id: string) => void;
  onRetry: (queueId: string) => void;
  onDismiss: (queueId: string) => void;
}

/** What goes at the end of a file's line for its state: Download when clean, Remove when the file is unusable, Retry when the upload failed. */
function Actions({ row, onDownload, onRemove, onRetry, onDismiss }: FileRowItemProps) {
  const { attachmentId: id, queueId, name, phase } = row;
  return (
    <>
      {phase === 'clean' && id && <button type="button" onClick={() => { onDownload(id); }} aria-label={`Download ${name}`} className={ACTION}>Download</button>}
      {(phase === 'blocked' || phase === 'scan_failed' || phase === 'clean') && id && <button type="button" onClick={() => { onRemove(id); }} aria-label={`Remove ${name}`} className={ACTION}>Remove</button>}
      {phase === 'upload_failed' && queueId && <button type="button" onClick={() => { onRetry(queueId); }} aria-label={`Retry ${name}`} className={ACTION}>Retry</button>}
      {phase === 'upload_failed' && queueId && <button type="button" onClick={() => { onDismiss(queueId); }} aria-label={`Dismiss ${name}`} className={ACTION}>Dismiss</button>}
    </>
  );
}

/** One file of the panel with the state it is in. Only a clean file can be downloaded. */
export function FileRowItem(props: FileRowItemProps) {
  const { row } = props;
  return (
    <li className="p-2 border border-lira-border rounded-lg">
      <div className="flex items-center gap-2">
        <div className="w-10 h-10 bg-lira-blue-light rounded flex items-center justify-center flex-shrink-0"><FileText className="w-5 h-5 text-lira-blue" aria-hidden="true" /></div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-lira-text truncate">{row.name}</p>
          <p className="text-3xs text-lira-muted">{formatBytes(row.size)}</p>
        </div>
        {row.phase === 'blocked' && <span className="text-2xs font-semibold text-red-700">{PHASE_LABEL.blocked}</span>}
        {row.phase === 'scan_failed' && <span className="text-2xs font-semibold text-amber-700">{PHASE_LABEL.scan_failed}</span>}
        <Actions {...props} />
      </div>
      <FileProgress phase={row.phase} percent={row.percent} name={row.name} />
      {row.phase === 'upload_failed' && <p role="alert" className="text-2xs text-red-700 mt-1">{row.message}</p>}
    </li>
  );
}
