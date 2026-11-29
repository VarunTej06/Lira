import { appStorage } from '../../utils/appStorage';

export interface AttachmentItem {
  id: string;
  name: string;
  size: number;
  type: string;
  uploadedAt: string;
  previewUrl?: string;
}

/** Sizes as people read them: 245.8 KB, 1 MB (no trailing .0). */
export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${parseFloat((bytes / 1024 ** i).toFixed(1))} ${units[i]}`;
}

export const SAMPLE_ATTACHMENTS: AttachmentItem[] = [
  { id: 'att-1', name: 'architecture_diagram_v2.png', size: 245760, type: 'image/png', uploadedAt: new Date(Date.now() - 3600000 * 4).toISOString() },
  { id: 'att-2', name: 'sprint_4_requirements.pdf', size: 1048576, type: 'application/pdf', uploadedAt: new Date(Date.now() - 3600000 * 24).toISOString() },
];

/** The list saved for this space, or null when nothing usable is saved yet. */
export const savedAttachments = (key: string): AttachmentItem[] | null => {
  try {
    const saved = JSON.parse(appStorage.get(key) || 'null');
    return Array.isArray(saved) && saved.length > 0 ? saved : null;
  } catch {
    return null;
  }
};
