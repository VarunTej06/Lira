import { useEffect } from 'react';
import { v4 as uuidv4 } from 'uuid';
import type { Attachment, AttachmentSource } from '../../types/issue';
import type { SourceId } from './AttachPickerParts';

export function cleanUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch { return null; }
}

/** A web link as an attachment: it is named after the host unless the person typed a name. */
export function linkAttachment(url: string, name: string, source: SourceId): Attachment {
  const host = new URL(url).hostname.replace(/^www\./, '');
  return { id: uuidv4(), name: name.trim() || host, size: 0, type: 'link', url, source: source as AttachmentSource, createdAt: new Date() };
}

/** Escape closes the window before any handler behind it sees the key. */
export function useEscapeToClose(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);
}
