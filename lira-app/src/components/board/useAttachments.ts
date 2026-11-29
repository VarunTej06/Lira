import { useEffect, useState } from 'react';
import { confirmDialog } from '../common/dialogStore';
import { useResetWhen } from '../../hooks/useResetWhen';
import { appStorage } from '../../utils/appStorage';
import { SAMPLE_ATTACHMENTS, savedAttachments, type AttachmentItem } from './attachmentsData';

/** The files attached to a space: loaded when the window opens, added, removed and saved to the browser. */
export function useAttachments(isOpen: boolean, storageKey: string) {
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [uploadNote, setUploadNote] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  // Load this space's list when the window opens (the sample files the first time)
  useResetWhen([isOpen, storageKey], () => {
    if (isOpen) setAttachments(savedAttachments(storageKey) ?? SAMPLE_ATTACHMENTS);
  });
  // The sample files are written once, the first time the window opens
  useEffect(() => {
    if (!isOpen || savedAttachments(storageKey)) return;
    try {
      JSON.parse(appStorage.get(storageKey) || 'null'); // throws when the saved list is unreadable: then leave it
      appStorage.set(storageKey, JSON.stringify(SAMPLE_ATTACHMENTS));
    } catch { /* unreadable list or storage unavailable */ }
  }, [isOpen, storageKey]);

  const flashSaved = () => { setSavedToast(true); setTimeout(() => setSavedToast(false), 2000); };

  /** Shows the new list and saves it (the thumbnails are only for this visit, so they are not saved). */
  const save = (items: AttachmentItem[]) => {
    setAttachments(items);
    try {
      appStorage.set(storageKey, JSON.stringify(items.map(({ id, name, size, type, uploadedAt }) => ({ id, name, size, type, uploadedAt }))));
    } catch (e) {
      console.error('Failed to save attachments to localStorage', e);
    }
  };

  const addFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: AttachmentItem[] = Array.from(files).map(file => ({
      id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name, size: file.size, type: file.type || 'application/octet-stream', uploadedAt: new Date().toISOString(),
      previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
    }));
    save([...added, ...attachments]);
    flashSaved();
    setUploadNote(`Added ${added.length} file${added.length > 1 ? 's' : ''}!`);
    setTimeout(() => setUploadNote(null), 2500);
  };

  const remove = (id: string) => {
    const item = attachments.find(a => a.id === id);
    if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl);
    save(attachments.filter(a => a.id !== id));
  };
  const clearAll = async () => {
    if (!(await confirmDialog({ title: 'Clear attachments', message: 'Clear all attachments for this space?', confirmLabel: 'Clear all', tone: 'danger' }))) return;
    attachments.forEach(a => { if (a.previewUrl) URL.revokeObjectURL(a.previewUrl); });
    save([]);
  };
  const saveNow = () => { save(attachments); flashSaved(); };

  return { attachments, uploadNote, savedToast, addFiles, remove, clearAll, saveNow };
}
