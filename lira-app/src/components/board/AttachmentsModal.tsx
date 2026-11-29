import type React from 'react';
import { File, Paperclip, CheckCircle2 } from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import type { Space } from '../../types/space';
import { AttachmentRow } from './AttachmentRow';
import { AttachmentsDropZone } from './AttachmentsDropZone';
import { formatBytes } from './attachmentsData';
import { useAttachments } from './useAttachments';

interface AttachmentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  space: Space | undefined;
}

export const AttachmentsModal: React.FC<AttachmentsModalProps> = ({ isOpen, onClose, space }) => {
  const storageKey = `lira_attachments_${space?.id ?? 'global'}`;
  const { attachments, uploadNote, savedToast, addFiles, remove, clearAll, saveNow } = useAttachments(isOpen, storageKey);
  const totalBytes = attachments.reduce((sum, item) => sum + item.size, 0);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Space Attachments · ${space?.name || 'Workspace'}`} size="lg">
      <div className="flex flex-col h-[560px] text-lira-text">
        <AttachmentsDropZone onFiles={addFiles} />

        {uploadNote && (
          <div className="mx-6 px-4 py-2 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-lg flex items-center gap-2 flex-shrink-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />{uploadNote}
          </div>
        )}

        <div className="px-6 py-2 flex items-center justify-between text-xs text-lira-muted border-b border-lira-border flex-shrink-0">
          <div className="flex items-center gap-2 font-medium">
            <Paperclip className="w-3.5 h-3.5 text-lira-muted" /><span>Files ({attachments.length})</span><span>•</span><span>Total size: {formatBytes(totalBytes)}</span>
          </div>
          {attachments.length > 0 && <button type="button" onClick={clearAll} className="text-lira-muted hover:text-red-600 transition-colors cursor-pointer text-xs font-medium">Clear all</button>}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-3 space-y-2">
          {attachments.length === 0 ? (
            <div className="text-center py-12 text-lira-muted">
              <File className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-xs font-medium">No attachments uploaded yet</p>
              <p className="text-2xs text-lira-muted mt-0.5">Drop files into the zone above to attach to this space.</p>
            </div>
          ) : attachments.map(att => <AttachmentRow key={att.id} att={att} onDelete={remove} />)}
        </div>

        <div className="px-6 py-3 border-t border-lira-border bg-gray-50 flex items-center justify-between text-xs flex-shrink-0">
          <span className="text-lira-muted text-2xs">Storage: <strong className="font-mono text-lira-text">{storageKey}</strong></span>
          <div className="flex items-center gap-2">
            <Button variant="primary" size="sm" onClick={saveNow}>Save Attachments</Button>
            <Button variant="secondary" size="sm" onClick={onClose}>Done</Button>
          </div>
        </div>
      </div>

      {savedToast && (
        <div className="fixed bottom-6 right-6 z-[100] flex items-center gap-2 px-4 py-2.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg animate-fade-in pointer-events-none">
          <CheckCircle2 className="w-4 h-4 text-white" /><span>✓ Saved</span>
        </div>
      )}
    </Modal>
  );
};
