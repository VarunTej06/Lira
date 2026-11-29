import { confirmDialog } from '../../common/dialogStore';
import type React from 'react';
import { useState } from 'react';
import type { Project } from '../../../types/project';
import { DEFAULT_CUSTOM_FIELDS, DEFAULT_WORKFLOW_STATES, type CustomFieldItem, type WorkflowStateItem } from './types';
import { appStorage } from '../../../utils/appStorage';

/** A saved list of the project settings (`workflowStates` or `customFields`), or the defaults when nothing usable is stored. */
function loadSettingList<T>(projectId: string, field: 'workflowStates' | 'customFields', fallback: T[]): T[] {
  try {
    const raw = appStorage.get(`lira_project_settings_${projectId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed[field]) && parsed[field].length > 0) return parsed[field];
    }
  } catch (e) {
    console.error(e);
  }
  return fallback;
}

function saveSettings(projectId: string, workflowStates: WorkflowStateItem[], customFields: CustomFieldItem[], onSaved: () => void) {
  try {
    const payload = { workflowStates, customFields, updatedAt: new Date().toISOString() };
    appStorage.set(`lira_project_settings_${projectId}`, JSON.stringify(payload));
    onSaved();
  } catch (err) {
    console.error('Failed to save project settings:', err);
  }
}

/** The settings of the project page: workflow state labels and custom fields, saved per project in the browser. */
export function useProjectSettings(project: Project, onDeleteProject?: (projectId: string) => void) {
  const [workflowStates, setWorkflowStates] = useState<WorkflowStateItem[]>(() => loadSettingList(project.id, 'workflowStates', DEFAULT_WORKFLOW_STATES));
  const [customFields, setCustomFields] = useState<CustomFieldItem[]>(() => loadSettingList(project.id, 'customFields', DEFAULT_CUSTOM_FIELDS));

  const [settingsSavedToast, setSettingsSavedToast] = useState(false);
  const [showAddFieldModal, setShowAddFieldModal] = useState(false);
  const [newFieldName, setNewFieldName] = useState('');
  const [newFieldType, setNewFieldType] = useState('Text');
  const [newFieldDesc, setNewFieldDesc] = useState('');

  const handleRenameState = (id: string, newLabel: string) => {
    setWorkflowStates(prev => prev.map(s => s.id === id ? { ...s, label: newLabel } : s));
  };

  const handleAddCustomField = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFieldName.trim()) return;
    const newField: CustomFieldItem = {
      id: `cf-${Date.now()}`,
      name: newFieldName.trim(),
      type: newFieldType,
      description: newFieldDesc.trim() || `Configured field for ${project.name}`,
    };
    setCustomFields(prev => [...prev, newField]);
    setNewFieldName('');
    setNewFieldDesc('');
    setShowAddFieldModal(false);
  };

  const handleRemoveCustomField = (id: string) => {
    setCustomFields(prev => prev.filter(f => f.id !== id));
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    saveSettings(project.id, workflowStates, customFields, () => {
      setSettingsSavedToast(true);
      setTimeout(() => setSettingsSavedToast(false), 2000);
    });
  };

  const handleDeleteProject = async () => {
    if (await confirmDialog({ title: 'Delete project', message: `Delete the project "${project.name}"? This cannot be undone. Its tickets stay in their space.`, confirmLabel: 'Delete project', tone: 'danger' })) {
      onDeleteProject?.(project.id);
    }
  };

  return {
    workflowStates,
    setWorkflowStates,
    customFields,
    setCustomFields,
    settingsSavedToast,
    showAddFieldModal,
    setShowAddFieldModal,
    newFieldName,
    setNewFieldName,
    newFieldType,
    setNewFieldType,
    newFieldDesc,
    setNewFieldDesc,
    handleRenameState,
    handleAddCustomField,
    handleRemoveCustomField,
    handleSaveSettings,
    handleDeleteProject,
  };
}
