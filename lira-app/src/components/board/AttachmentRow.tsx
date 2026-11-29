import { File, FileText, Image as ImageIcon, Trash2, Download } from 'lucide-react';
import { formatBytes, type AttachmentItem } from './attachmentsData';

function FileIcon({ type }: { type: string }) {
  if (type.startsWith('image/')) return <ImageIcon className="w-5 h-5 text-lira-blue" />;
  if (type.includes('pdf') || type.includes('text') || type.includes('doc')) return <FileText className="w-5 h-5 text-amber-500" />;
  return <File className="w-5 h-5 text-lira-blue" />;
}

/** One file in the list: thumbnail or icon, name, size and date, with open and delete. */
export function AttachmentRow({ att, onDelete }: { att: AttachmentItem; onDelete: (id: string) => void }) {
  return (
    <div className="flex items-center justify-between p-3 border border-lira-border rounded-xl hover:border-lira-blue/40 hover:bg-gray-50/50 transition-all group bg-white">
      <div className="flex items-center gap-3 min-w-0 flex-1 pr-3">
        {att.previewUrl ? (
          <img src={att.previewUrl} alt={att.name} className="w-10 h-10 rounded-lg object-cover border border-lira-border flex-shrink-0" />
        ) : (
          <div className="w-10 h-10 rounded-lg bg-gray-50 border border-lira-border flex items-center justify-center flex-shrink-0"><FileIcon type={att.type} /></div>
        )}
        <div className="min-w-0 flex-1">
          <h5 className="text-xs font-bold text-lira-text truncate group-hover:text-lira-blue transition-colors" title={att.name}>{att.name}</h5>
          <div className="flex items-center gap-2 mt-0.5 text-2xs text-lira-muted">
            <span>{formatBytes(att.size)}</span><span>•</span><span>{new Date(att.uploadedAt).toLocaleDateString()}</span>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0">
        {att.previewUrl && (
          <a href={att.previewUrl} target="_blank" rel="noopener noreferrer" className="p-1.5 text-lira-muted hover:text-lira-blue rounded-lg hover:bg-gray-100 transition-colors" title="Open image in new tab"><Download className="w-4 h-4" /></a>
        )}
        <button type="button" onClick={() => onDelete(att.id)} className="p-1.5 text-lira-muted hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer" title="Delete attachment" aria-label="Delete attachment"><Trash2 className="w-4 h-4" /></button>
      </div>
    </div>
  );
}
