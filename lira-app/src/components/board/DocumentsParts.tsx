import type { ReactNode, RefObject } from 'react';
import { FileText, Check, Eye, Edit3 } from 'lucide-react';
import { Button } from '../common/Button';
import { MarkdownPreview } from './MarkdownPreview';
import { wordCount } from './docsText';

export type DocumentTab = 'edit' | 'preview';

const TAB = 'px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5';
/** "Saved at 10:32" or "Unsaved changes". */
function SaveStatus({ saved, at }: { saved: boolean; at: string | null }) {
  if (!saved) return <span className="text-amber-700 font-medium bg-amber-50 px-2 py-0.5 rounded border border-amber-200">Unsaved changes</span>;
  return (
    <span className="text-emerald-700 font-medium flex items-center gap-1 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
      <Check className="w-3.5 h-3.5" /> Saved {at && `at ${at}`}
    </span>
  );
}

function EmptyDocument() {
  return (
    <div className="text-center py-16 text-lira-muted">
      <FileText className="w-10 h-10 mx-auto mb-2 opacity-40" />
      <p className="text-xs">This document is empty. Switch to the editor to add notes.</p>
    </div>
  );
}

/** The Markdown Editor / Preview tabs, the save status and the Save button. */
export function DocumentsHeader({ activeTab, onTab, saved, lastSavedAt, saveButton }: {
  activeTab: DocumentTab; onTab: (tab: DocumentTab) => void; saved: boolean; lastSavedAt: string | null; saveButton: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between px-6 py-2.5 border-b border-lira-border bg-gray-50/70 flex-shrink-0">
      <div className="flex items-center gap-1.5">
        {([['edit', Edit3, 'Markdown Editor'], ['preview', Eye, 'Preview Document']] as const).map(([tab, Icon, label]) => (
          <button type="button" key={tab} onClick={() => onTab(tab)} className={`${TAB} ${activeTab === tab ? 'bg-lira-blue text-lira-on-blue' : 'text-lira-muted hover:text-lira-text hover:bg-gray-200/60'}`}>
            <Icon className="w-3.5 h-3.5" />{label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2 text-xs">
        <SaveStatus saved={saved} at={lastSavedAt} />
        {saveButton}
      </div>
    </div>
  );
}

/** The textarea, or the rendered preview of the same text. */
export function DocumentsBody({ activeTab, textarea, content, onEdit, onSaveKey }: {
  activeTab: DocumentTab; textarea: RefObject<HTMLTextAreaElement>; content: string; onEdit: (text: string) => void; onSaveKey: () => void;
}) {
  return (
    <div className="flex-1 overflow-hidden p-6 bg-white flex flex-col">
      {activeTab === 'edit' ? (
        <textarea
          ref={textarea}
          id="docs-textarea"
          value={content}
          onChange={e => onEdit(e.target.value)}
          onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); onSaveKey(); } }}
          placeholder="Type your markdown documentation, sprint plan, or architecture notes here... (Ctrl+S to save)"
          className="w-full flex-1 p-4 font-mono text-xs text-lira-text border border-lira-border rounded-xl resize-none focus:outline-none focus:border-lira-blue focus:ring-1 focus:ring-lira-blue leading-relaxed bg-gray-50/30"
          spellCheck={false}
        />
      ) : (
        <div className="w-full flex-1 p-6 border border-lira-border rounded-xl overflow-y-auto bg-gray-50/20">
          {content.trim() ? <MarkdownPreview text={content} /> : <EmptyDocument />}
        </div>
      )}
    </div>
  );
}

/** Where it is stored, the word and character counts, and Save / Done. */
export function DocumentsFooter({ storageKey, content, saveButton, onClose }: { storageKey: string; content: string; saveButton: ReactNode; onClose: () => void }) {
  return (
    <div className="px-6 py-2.5 border-t border-lira-border bg-gray-50 flex items-center justify-between text-2xs text-lira-muted flex-shrink-0">
      <div className="flex items-center gap-3">
        <span>Storage: <strong className="font-mono text-lira-text">{storageKey}</strong></span>
        <span>•</span><span>{wordCount(content)} words</span><span>•</span><span>{content.length} characters</span>
      </div>
      <div className="flex items-center gap-2">
        {saveButton}
        <Button variant="secondary" size="xs" onClick={onClose}>Done</Button>
      </div>
    </div>
  );
}
