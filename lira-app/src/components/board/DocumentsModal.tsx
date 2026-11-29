import { notifySaved } from '../common/savedToastStore';
import { confirmDialog } from '../common/dialogStore';
import React, { useState, useRef } from 'react';
import { Save, Download, Bold, Italic, Heading, List, CheckSquare, Code, Trash2, Copy } from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import type { Space } from '../../types/space';
import { useDocumentNotes } from './useDocumentNotes';
import { wrapSelection } from './docsText';
import { DocumentsBody, DocumentsFooter, DocumentsHeader, type DocumentTab } from './DocumentsParts';
import { withKeys } from '../../utils/listKeys';

interface DocumentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  space: Space | undefined;
}

/** Formatting buttons: [title, icon, text before the selection, text after it]. */
const FORMAT_BUTTONS = [
  ['Bold', Bold, '**', '**'],
  ['Italic', Italic, '*', '*'],
  ['Heading', Heading, '## ', ''],
  null,
  ['Bullet List', List, '- ', ''],
  ['Checklist Item', CheckSquare, '- [ ] ', ''],
  ['Code Block', Code, '```\n', '\n```'],
] as const;

const TOOL = 'p-1.5 hover:bg-gray-100 hover:text-lira-text rounded cursor-pointer';
const ACTION = 'p-1.5 hover:bg-gray-100 hover:text-lira-text rounded cursor-pointer flex items-center gap-1 text-2xs';

/** The formatting buttons on the left; copy, export and reset on the right. */
function EditorToolbar({ copied, onFormat, onCopy, onExport, onReset }: { copied: boolean; onFormat: (before: string, after: string) => void; onCopy: () => void; onExport: () => void; onReset: () => void }) {
  return (
    <div className="flex items-center justify-between px-6 py-1.5 border-b border-lira-border bg-white text-xs text-lira-muted flex-shrink-0">
      <div className="flex items-center gap-1">
        {withKeys(FORMAT_BUTTONS, b => (b === null ? 'divider' : b[0])).map(({ key, item: b }) => b === null
          ? <div key={key} className="w-px h-4 bg-lira-border mx-1" />
          : <button key={b[0]} type="button" onClick={() => onFormat(b[2], b[3])} className={TOOL} title={b[0]}>{React.createElement(b[1], { className: 'w-3.5 h-3.5' })}</button>)}
      </div>
      <div className="flex items-center gap-2">
        <button type="button" onClick={onCopy} className={ACTION} title="Copy markdown text"><Copy className="w-3 h-3" />{copied ? 'Copied!' : 'Copy'}</button>
        <button type="button" onClick={onExport} className={ACTION} title="Export as Markdown (.md)"><Download className="w-3 h-3" />Export .md</button>
        <button type="button" onClick={onReset} className={`${ACTION} hover:bg-red-50 hover:text-red-600`} title="Reset note"><Trash2 className="w-3 h-3" />Reset</button>
      </div>
    </div>
  );
}

export const DocumentsModal: React.FC<DocumentsModalProps> = ({ isOpen, onClose, space }) => {
  const storageKey = `lira_docs_${space?.id ?? 'global'}`;
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [activeTab, setActiveTab] = useState<DocumentTab>('edit');
  const [copied, setCopied] = useState(false);
  const { content, saved, lastSavedAt, edit, save, reset } = useDocumentNotes(isOpen, storageKey, space?.name);

  /** Saves when there is something to save (and says so); the Save buttons also close the window, Ctrl+S does not. */
  const saveAndClose = (close = true) => {
    if (!saved) { save(); notifySaved('Document saved'); }
    if (close) onClose();
  };

  /** Wraps the selected text (or the word "text") in the given marks, then puts the cursor back on it. */
  const insertMarkdown = (before: string, after = '') => {
    const el = textarea.current;
    if (!el) return;
    const next = wrapSelection(el.value, el.selectionStart, el.selectionEnd, before, after);
    edit(next.text);
    setTimeout(() => { el.focus(); el.setSelectionRange(next.selectStart, next.selectEnd); }, 10);
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${space?.key || 'space'}-docs.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copy = () => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const askReset = async () => {
    if (await confirmDialog({ title: 'Reset document', message: 'Reset this document to the default template? Any unsaved edits will be lost.', confirmLabel: 'Reset', tone: 'danger' })) reset();
  };

  const saveButton = (
    <Button variant="primary" size="xs" onClick={() => saveAndClose()} className="flex items-center gap-1"><Save className="w-3.5 h-3.5" />Save</Button>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Documents & Notes · ${space?.name || 'Workspace'}`} size="xl">
      <div className="flex flex-col h-[600px] text-lira-text">
        <DocumentsHeader activeTab={activeTab} onTab={setActiveTab} saved={saved} lastSavedAt={lastSavedAt} saveButton={saveButton} />

        {activeTab === 'edit' && <EditorToolbar copied={copied} onFormat={insertMarkdown} onCopy={copy} onExport={download} onReset={() => void askReset()} />}

        <DocumentsBody activeTab={activeTab} textarea={textarea} content={content} onEdit={edit} onSaveKey={() => saveAndClose(false)} />

        <DocumentsFooter storageKey={storageKey} content={content} saveButton={saveButton} onClose={onClose} />
      </div>
    </Modal>
  );
};
