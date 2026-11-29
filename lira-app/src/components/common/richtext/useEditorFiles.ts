import { useCallback } from 'react';
import type { Editor } from '@tiptap/react';
import type { Attachment } from '../../../types/issue';
import { readAttachment } from '../../../utils/attachments';
import { isHosted } from '../../../utils/edition';
import { alertDialog } from '../dialogStore';
import { insertAttachment, screenshotName } from './editorAttachments';
import { useLatest } from '../../../hooks/useLatest';

/** Putting files into the text: attachments go in at the cursor and join the ticket's attachments; dropped or pasted files are read first. */
export function useEditorFiles(attachments: Attachment[], onAttachmentsChange: ((attachments: Attachment[]) => void) | undefined) {
  const attachmentsRef = useLatest(attachments);
  const onAttachRef = useLatest(onAttachmentsChange);

  // attachments (files, pictures, links) go into the text at the cursor, and join the ticket's attachments
  const insertAttachments = useCallback(async (items: Attachment[], editor: Editor | null) => {
    if (!items.length || !editor) return;
    const tooBig = items.filter(attachment => insertAttachment(editor, attachment)).map(a => a.name);
    onAttachRef.current?.([...attachmentsRef.current, ...items]);
    if (tooBig.length) {
      await alertDialog({
        title: 'File not stored',
        message: `${tooBig.join(', ')} ${tooBig.length === 1 ? 'is' : 'are'} bigger than 2 MB. The name is kept in the text, but the file itself is not stored in Liraspaces.`,
      });
    }
  }, [attachmentsRef, onAttachRef]);

  // files from a drop or a paste (a pasted screenshot is always called "image.png": give each one its own name)
  const addFiles = useCallback(async (files: File[], editor: Editor | null) => {
    if (!files.length || !editor) return;
    if (isHosted()) {
      // a file kept inside the text would only live in this browser; ticket files go to the server from the Attachments section
      await alertDialog({ title: 'Add files as attachments', message: 'Files cannot be placed inside the text. Add them in the Attachments section of the ticket.' });
      return;
    }
    const items: Attachment[] = [];
    for (const f of files) {
      const named = screenshotName(f);
      items.push((await readAttachment(named)).attachment);
    }
    await insertAttachments(items, editor);
  }, [insertAttachments]);

  return { attachmentsRef, insertAttachments, addFiles };
}
