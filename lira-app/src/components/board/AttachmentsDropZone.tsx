import type React from 'react';
import { useRef, useState } from 'react';
import { UploadCloud } from 'lucide-react';

/** The "drop files or browse" box with its hidden file input. */
export function AttachmentsDropZone({ onFiles }: { onFiles: (files: FileList | null) => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [draggingOver, setDraggingOver] = useState(false);

  const dragEvents = {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setDraggingOver(true); },
    onDragLeave: (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setDraggingOver(false); },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setDraggingOver(false); onFiles(e.dataTransfer.files); },
  };

  return (
    <div className="p-6 pb-4 flex-shrink-0">
      <input type="file" ref={fileInput} onChange={e => { onFiles(e.target.files); if (fileInput.current) fileInput.current.value = ''; }} multiple className="hidden" />
      <button
        type="button"
        data-drop-zone
        {...dragEvents}
        onClick={() => fileInput.current?.click()}
        className={`w-full border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all select-none ${draggingOver ? 'border-lira-blue bg-lira-blue-light/80 ring-4 ring-lira-blue/15 scale-[1.01]' : 'border-lira-border bg-gray-50/60 hover:bg-gray-100/60 hover:border-lira-blue/60'}`}
      >
        <span className="block flex flex-col items-center justify-center space-y-2">
          <span className="block p-3 bg-white rounded-full border border-lira-border text-lira-blue"><UploadCloud className="w-6 h-6 animate-pulse" /></span>
          <span className="block">
            <span className="block text-sm font-semibold text-lira-text">Drop files to upload or <span className="text-lira-blue hover:underline">browse</span></span>
            <span className="block text-xs text-lira-muted mt-0.5">Supports images, documents, PDFs, specifications (unlimited local storage)</span>
          </span>
        </span>
      </button>
    </div>
  );
}
