import { AttachPicker } from '../../issue/AttachPicker';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import type { Attachment } from '../../../types/issue';
import { toEditorHtml, toStoredHtml } from '../../../utils/richText';
import { downloadAttachment } from '../../../utils/attachments';
import { alertDialog } from '../dialogStore';
import { editorExtensions } from './editorExtensions';
import { useEditorFiles } from './useEditorFiles';
import { filesFromClipboard } from './editorAttachments';
import { EditorToolbar } from './EditorToolbar';
import { useLatest } from '../../../hooks/useLatest';
import { must } from '../../../utils/must';

interface RichTextEditorProps {
  /** The stored description (HTML from this editor, or older Markdown). */
  value: string;
  onChange: (stored: string) => void;
  /** The ticket's attachments. Files added in the description are added here too. */
  attachments?: Attachment[];
  onAttachmentsChange?: (attachments: Attachment[]) => void;
  placeholder?: string;
  /** Height of the writing area when empty, in pixels. */
  minHeight?: number;
  autoFocus?: boolean;
  /** `compact` is the short toolbar used for comments. */
  variant?: 'full' | 'compact';
  /** Show the text only (no toolbar, not editable). Used to display saved comments. */
  readOnly?: boolean;
  ariaLabel?: string;
  /** Called on Ctrl+Enter. */
  onSubmit?: () => void;
}

/**
 * The description editor: headings, bold, italic, underline, strikethrough, bullet / numbered / checkbox lists, quotes,
 * code, links, text colour, highlight, @mentions, and files (pictures appear in the text and every file joins the
 * ticket's attachments).
 */
export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value, onChange, attachments = [], onAttachmentsChange, placeholder = 'Add a description...', minHeight = 140, autoFocus,
  variant = 'full', readOnly = false, ariaLabel = 'Description', onSubmit,
}) => {
  const compact = variant === 'compact';
  const onSubmitRef = useLatest(onSubmit);
  const onChangeRef = useLatest(onChange);
  const lastEmitted = useRef<string>(value);
  const { attachmentsRef, insertAttachments, addFiles } = useEditorFiles(attachments, onAttachmentsChange);

  const editor = useEditor({
    extensions: editorExtensions(placeholder),
    content: toEditorHtml(value, attachments),
    editable: !readOnly,
    autofocus: autoFocus ? 'end' : false,
    editorProps: {
      attributes: { class: 'lira-rich-body', style: `min-height:${readOnly ? 0 : minHeight}px`, 'aria-label': ariaLabel, role: 'textbox', 'aria-multiline': 'true' },
      handleKeyDown: (_view, event) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && onSubmitRef.current) { event.preventDefault(); onSubmitRef.current(); return true; }
        return false;
      },
      handleDrop: (_view, event) => {
        const files = Array.from((event as DragEvent).dataTransfer?.files ?? []);
        if (!files.length) return false;
        event.preventDefault();
        void addFilesRef.current(files);
        return true;
      },
      handlePaste: (_view, event) => {
        const files = filesFromClipboard(event.clipboardData);
        if (!files.length) return false;
        event.preventDefault();
        void addFilesRef.current(files);
        return true;
      },
      handleClick: (_view, _pos, event) => {
        const a = (event.target as HTMLElement | null)?.closest?.('a[href^="#attachment-"]');
        if (!a) return false;
        event.preventDefault();
        const id = must(a.getAttribute('href')).slice('#attachment-'.length);
        const att = attachmentsRef.current.find(x => x.id === id);
        if (att && !downloadAttachment(att)) void alertDialog({ title: 'File not stored', message: `${att.name} was too big to store in Liraspaces, so it cannot be downloaded.` });
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const stored = toStoredHtml(ed.getHTML());
      lastEmitted.current = stored;
      onChangeRef.current(stored);
    },
  });

  // switching between reading and editing must not need a new editor
  useEffect(() => { if (editor && editor.isEditable === readOnly) editor.setEditable(!readOnly); }, [editor, readOnly]);

  const addFilesRef = useLatest((files: File[]) => addFiles(files, editor));
  const [pickerOpen, setPickerOpen] = useState(false);

  // a different ticket (or a reset) arrives from outside
  useEffect(() => {
    if (!editor || value === lastEmitted.current) return;
    lastEmitted.current = value;
    editor.commands.setContent(toEditorHtml(value, attachmentsRef.current), { emitUpdate: false });
  }, [value, editor, attachmentsRef]);

  if (!editor) return <div className="rounded-lg border border-lira-border h-[200px] animate-pulse bg-gray-50" aria-busy />;
  if (readOnly) return <div className="lira-rich lira-rich-readonly" data-testid="rich-view"><EditorContent editor={editor} /></div>;

  return (
    <div className="lira-rich rounded-lg border border-lira-border bg-white focus-within:border-lira-blue focus-within:ring-1 focus-within:ring-lira-blue transition-all" data-testid="rich-editor">
      <EditorToolbar editor={editor} compact={compact} onAttach={() => setPickerOpen(true)} />
      <AttachPicker open={pickerOpen} onClose={() => setPickerOpen(false)} onAdd={items => { void insertAttachments(items, editor); }} />
      <EditorContent editor={editor} className={`${compact ? 'max-h-[260px]' : 'max-h-[420px]'} overflow-y-auto px-3 py-2.5`} />
    </div>
  );
};
