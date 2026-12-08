import { useRef, useState } from 'react';
import { Download, FileText, Paperclip, X } from 'lucide-react';
import type { Attachment } from '../../types/issue';
import { draftFile } from '../../services/commentUploads';
import { startDownload } from '../../services/fileDownload';
import { formatBytes } from '../../utils/attachments';
import { activeOrg } from '../../utils/hostedOrg';
import { must } from '../../utils/must';
import { chipState } from '../../utils/attachmentRows';
import { PHASE_LABEL, phaseText, type UploadPhase } from '../../utils/attachmentStatus';
import { useUploadQueue } from '../../hooks/useUploadQueue';
import { reportError } from '../../utils/reportError';

interface CommentFilesProps {
  files: Attachment[];
  /** Given while the comment is being written or edited: files can be added and taken off. Without it the files can only be downloaded. */
  onChange?: (files: Attachment[]) => void;
}

const NEEDS_ATTENTION: Partial<Record<UploadPhase, string>> = { blocked: 'text-red-700', scan_failed: 'text-amber-700', upload_failed: 'text-red-700' };

/** The state of a file on its way, as short text on its chip. A file this tab knows nothing about shows nothing and keeps its Download. */
function ChipState({ phase, percent }: { phase: UploadPhase; percent: number }) {
  if (phase === 'clean') return null;
  const waiting = phase === 'uploading' || phase === 'checking';
  return (
    <span role={waiting ? 'status' : undefined} className={`text-3xs ${NEEDS_ATTENTION[phase] ?? 'text-lira-muted'}`}>
      {waiting ? `${phaseText(phase, percent)}${phase === 'checking' ? '…' : ''}` : PHASE_LABEL[phase]}
    </span>
  );
}

/** Hosted edition: the files of one comment. They are ticket attachments, so they download from the server and have no copy in the browser. */
export function CommentFiles({ files, onChange }: CommentFilesProps) {
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState('');
  const queue = useUploadQueue();

  const download = async (file: Attachment) => {
    const org = activeOrg();
    setProblem(org ? await startDownload(org, file.id) : 'You are not signed in to an organisation.');
  };
  const add = (picked: FileList | null) => {
    if (picked?.length) must(onChange)([...files, ...Array.from(picked).map(draftFile)]);
  };

  if (!onChange && files.length === 0) return null;
  return (
    <div className="mt-2 space-y-1.5" data-testid="comment-files">
      {onChange && (
        <>
          <button type="button" onClick={() => input.current?.click()} className="flex items-center gap-1.5 text-xs text-lira-muted hover:text-lira-blue cursor-pointer">
            <Paperclip className="w-3.5 h-3.5" aria-hidden="true" /> Attach files
          </button>
          <input ref={input} type="file" multiple hidden aria-label="Choose files for the comment" onChange={e => { add(e.target.files); e.target.value = ''; }} />
        </>
      )}
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {files.map(file => {
            const state = chipState(file.id, queue);
            return (
            <li key={file.id} className="flex items-center gap-2 px-2 py-1 border border-lira-border rounded-lg text-xs text-lira-text">
              <FileText className="w-3.5 h-3.5 text-lira-blue" aria-hidden="true" />
              <span className="truncate max-w-xs">{file.name}</span>
              <span className="text-3xs text-lira-muted">{formatBytes(file.size)}</span>
              {state && <ChipState {...state} />}
              {onChange
                ? <button type="button" aria-label={`Remove ${file.name}`} title="Remove" onClick={() => onChange(files.filter(f => f.id !== file.id))} className="p-0.5 rounded hover:bg-red-50 text-lira-muted hover:text-red-500"><X className="w-3 h-3" aria-hidden="true" /></button>
                : (!state || state.phase === 'clean') && <button type="button" aria-label={`Download ${file.name}`} title="Download" onClick={() => { download(file).catch(reportError('download a file')); }} className="p-0.5 rounded hover:bg-gray-200 text-lira-muted"><Download className="w-3 h-3" aria-hidden="true" /></button>}
            </li>
            );
          })}
        </ul>
      )}
      {problem && <p role="alert" className="text-xs text-red-600">{problem}</p>}
    </div>
  );
}
