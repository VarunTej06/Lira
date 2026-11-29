import StarterKit from '@tiptap/starter-kit';
import { Placeholder } from '@tiptap/extensions';
import Highlight from '@tiptap/extension-highlight';
import { TextStyle, Color } from '@tiptap/extension-text-style';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import Mention from '@tiptap/extension-mention';
import Image from '@tiptap/extension-image';
import { mentionSuggestion } from './mentions';

/** An image that remembers which attachment it shows, so the picture is stored once (in the attachment) and not twice. */
const AttachmentImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      attachmentId: {
        default: null,
        parseHTML: el => el.getAttribute('data-attachment-id'),
        renderHTML: attrs => (attrs.attachmentId ? { 'data-attachment-id': attrs.attachmentId as string } : {}),
      },
    };
  },
});

/** Everything the description editor can write: headings, lists, links, colour, highlight, mentions and pictures. */
export const editorExtensions = (placeholder: string) => [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' } },
  }),
  Placeholder.configure({ placeholder }),
  TextStyle,
  Color,
  Highlight.configure({ multicolor: true }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Mention.configure({ HTMLAttributes: { class: 'lira-mention' }, suggestion: mentionSuggestion }),
  AttachmentImage.configure({ allowBase64: true, inline: false }),
];
