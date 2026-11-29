import type React from 'react';
import { useState } from 'react';
import { createSpace, updateSpace } from '../../hooks/useSpaces';
import type { Space } from '../../types/space';
import { useResetWhen } from '../../hooks/useResetWhen';
import { DEFAULT_SPACE_ICON, SPACE_COLOR, spaceIconKey } from '../../utils/spaceIcon';
import { keyFromName, spaceFormFields } from '../../utils/spaceForm';

interface Options {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (id: number) => void;
  editingSpace?: Space | null;
  onUpdated?: (space: Space) => void;
}

/** The fields of the create / edit space form, and what saving does. */
export function useCreateSpaceForm({ isOpen, onClose, onCreated, editingSpace, onUpdated }: Options) {
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [icon, setIcon] = useState<string>(DEFAULT_SPACE_ICON);
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const resetForm = () => {
    setName(''); setKey(''); setIcon(DEFAULT_SPACE_ICON); setDescription(''); setError('');
  };

  useResetWhen([isOpen, editingSpace], () => {
    if (editingSpace) {
      setName(editingSpace.name || '');
      setKey(editingSpace.key || '');
      setIcon(spaceIconKey(editingSpace.icon)); // an older emoji becomes its icon name on the next save
      setDescription(editingSpace.description || '');
      setError('');
    } else {
      resetForm();
    }
  });

  const handleNameChange = (v: string) => {
    setName(v);
    if (!editingSpace) setKey(keyFromName(v));
  };

  const save = async () => {
    const now = new Date();
    const fields = spaceFormFields(name, key, icon, description);
    if (editingSpace?.id) {
      await updateSpace(editingSpace.id, { ...fields, updatedAt: now });
      onUpdated?.({ ...editingSpace, ...fields, updatedAt: now });
      onClose();
    } else {
      const id = await createSpace({ ...fields, color: SPACE_COLOR, createdAt: now, updatedAt: now });
      onCreated(id);
      onClose();
      resetForm();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError('Name is required'); return; }
    if (!key.trim()) { setError('Key is required'); return; }
    setLoading(true);
    setError('');
    try {
      await save();
    } catch {
      setError(editingSpace ? 'Failed to update space.' : 'Failed to create space.');
    } finally {
      setLoading(false);
    }
  };

  return { name, key, setKey, icon, setIcon, description, setDescription, loading, error, resetForm, handleNameChange, handleSubmit };
}
