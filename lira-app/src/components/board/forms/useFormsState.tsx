import { notifySaved } from '../../common/savedToastStore';
import { confirmDialog } from '../../common/dialogStore';
import type React from 'react';
import { useState, useEffect } from 'react';
import type { Space } from '../../../types/space';
import { useResetWhen } from '../../../hooks/useResetWhen';
import { appStorage } from '../../../utils/appStorage';
import { isHosted } from '../../../utils/edition';
import { DEFAULT_SAMPLE_FORMS, savedForms, type IntakeForm } from './formsData';
import { useFormBuilder } from './useFormBuilder';

export interface FormsModalProps {
  isOpen: boolean;
  onClose: () => void;
  space: Space | undefined;
}

/** The intake forms of a space: the saved list, the builder fields and saving. */
export function useFormsState(props: FormsModalProps) {
  const { isOpen, onClose, space } = props;
  const storageKey = `lira_forms_${space?.id ?? 'global'}`;

  const [forms, setForms] = useState<IntakeForm[]>([]);
  const [activeTab, setActiveTab] = useState<'list' | 'builder'>('list');
  const [previewForm, setPreviewForm] = useState<IntakeForm | null>(null);

  const builder = useFormBuilder();
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Load saved forms from localStorage
  useResetWhen([isOpen, storageKey], () => {
    if (isOpen) setForms(savedForms(storageKey) ?? (isHosted() ? [] : DEFAULT_SAMPLE_FORMS));
  });
  // Seed the sample forms once, the first time the window opens
  useEffect(() => {
    if (!isOpen || savedForms(storageKey) || isHosted()) return;
    try { appStorage.set(storageKey, JSON.stringify(DEFAULT_SAMPLE_FORMS)); } catch { /* storage unavailable */ }
  }, [isOpen, storageKey]);

  const saveFormsToStorage = (updatedForms: IntakeForm[]) => {
    setForms(updatedForms);
    try {
      appStorage.set(storageKey, JSON.stringify(updatedForms));
    } catch (e) {
      console.error('Failed to save intake forms to localStorage', e);
    }
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const { formTitle, formDesc, fields, setBuilderError } = builder;
    if (!formTitle.trim()) {
      setBuilderError('Please provide a form title.');
      return;
    }
    if (fields.length === 0) {
      setBuilderError('Please add at least one field to the form.');
      return;
    }

    const newForm: IntakeForm = {
      id: `form-${Date.now()}`,
      spaceId: space?.id,
      title: formTitle.trim(),
      description: formDesc.trim() || undefined,
      fields,
      createdAt: new Date().toISOString(),
    };

    const updated = [newForm, ...forms];
    saveFormsToStorage(updated);

    builder.resetBuilder();
    notifySaved('Form saved');
    setActiveTab('list');

    setTimeout(() => setSuccessToast(null), 2000);
  };

  const handleDeleteForm = async (id: string) => {
    if (!(await confirmDialog({ title: 'Delete form', message: 'Delete this intake form?', confirmLabel: 'Delete form', tone: 'danger' }))) return;
    const updated = forms.filter(f => f.id !== id);
    saveFormsToStorage(updated);
    if (previewForm?.id === id) setPreviewForm(null);
  };

  return {
    isOpen, onClose, space, storageKey, forms, setForms, activeTab, setActiveTab, previewForm, setPreviewForm,
    ...builder,
    successToast, setSuccessToast, saveFormsToStorage, handleSaveForm, handleDeleteForm,
  };
}

export type FormsState = ReturnType<typeof useFormsState>;
