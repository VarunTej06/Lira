import sanitizeHtml from 'sanitize-html';

/**
 * What the app's editor writes (lira-app `editorExtensions.ts`): headings, text marks, lists, task lists (a checkbox in a label),
 * links, pictures, mentions, text colour and highlight. Anything else is dropped, with the contents of script, style and similar tags.
 */
const TAGS = ['p', 'br', 'h1', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 's', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'a', 'img', 'span', 'mark', 'hr', 'div', 'label', 'input'];
const COLOUR = [/^#[0-9a-f]{3,8}$/i, /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*[\d.]+\s*)?\)$/i, /^[a-z]{3,20}$/i];
/** A picture pasted into the editor may be stored as a data address; only the raster kinds, never SVG, which can carry script. */
const IMAGE_DATA_URL = /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=]+$/i;
const LINK_TARGET = '_blank';

const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: TAGS,
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'data-attachment-id'],
    span: ['data-type', 'data-id', 'data-label', 'class', 'style'],
    mark: ['data-color', 'style'],
    ul: ['data-type'], ol: ['start'], li: ['data-type', 'data-checked'],
    input: ['type', 'checked'],
  },
  allowedClasses: { span: ['lira-mention'] },
  allowedStyles: { span: { color: COLOUR }, mark: { 'background-color': COLOUR, color: [/^inherit$/, ...COLOUR] } },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: { img: ['http', 'https', 'data'] },
  allowProtocolRelative: false,
  // A link opens in a new tab only when the editor asked for it, and never lets the new page reach back.
  transformTags: {
    a: (tag, { target, ...attribs }) => ({ tagName: tag, attribs: { ...attribs, ...(target === LINK_TARGET ? { target } : {}), rel: 'noopener noreferrer nofollow' } }),
  },
  exclusiveFilter: frame => (frame.tag === 'input' && frame.attribs.type !== 'checkbox') || (frame.tag === 'img' && frame.attribs.src?.startsWith('data:') === true && !IMAGE_DATA_URL.test(frame.attribs.src)),
};

/** Text that holds no tag, comment or declaration is plain text or Markdown: left as typed, since escaping it would change what it says. */
const HAS_MARKUP = /<[a-z/!?]/i;

/**
 * Cleans rich text on write, so a hostile page can never be stored for another person's session to run (threat T2). The app
 * sanitises again when it renders; this is the server's own line, which does not depend on the client being honest.
 */
export function cleanRichText(html: string): string {
  return HAS_MARKUP.test(html) ? sanitizeHtml(html, OPTIONS) : html;
}

/** The rich-text fields of a ticket as a request sends them: the description and, in an import, the text of each comment. */
export function cleanTicketText<T extends Record<string, unknown>>(fields: T): T {
  const cleaned: Record<string, unknown> = { ...fields };
  if (typeof cleaned.description === 'string') cleaned.description = cleanRichText(cleaned.description);
  if (Array.isArray(cleaned.comments)) cleaned.comments = cleaned.comments.map((c: { content: string }) => ({ ...c, content: cleanRichText(c.content) }));
  return cleaned as T;
}
