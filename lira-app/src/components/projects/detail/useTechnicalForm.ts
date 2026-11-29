import { loadProfile } from '../../../utils/userPrefs';
import type React from 'react';
import { useState } from 'react';
import type { Project } from '../../../types/project';
import { writeProjects } from '../../../hooks/useProjects';
import { useResetWhen } from '../../../hooks/useResetWhen';
import { appStorage } from '../../../utils/appStorage';

/** Writes the edited project into the saved project list, when there is one. */
function persistProject(updated: Project) {
  try {
    const raw = appStorage.get('lira_projects');
    if (raw) {
      const list: Project[] = JSON.parse(raw);
      writeProjects(list.map(p => p.id === updated.id ? updated : p));
    }
  } catch (err) {
    console.error('Failed to update project in localStorage:', err);
  }
}

/** The technical-details form (repo, description, lead, environments) of the project page. */
export function useTechnicalForm(project: Project, onUpdateProject?: (updated: Project) => void) {
  const [repoUrl, setRepoUrl] = useState(project.repoUrl || '');
  const [description, setDescription] = useState(project.description || '');
  const [lead, setLead] = useState(project.lead || 'Varun Tej');
  const [environments, setEnvironments] = useState<string[]>(
    project.environments && project.environments.length > 0
      ? project.environments
      : ['Development', 'Staging', 'Production']
  );
  const [newEnvInput, setNewEnvInput] = useState('');
  const [techSavedToast, setTechSavedToast] = useState(false);

  useResetWhen([project], () => {
    setRepoUrl(project.repoUrl || '');
    setDescription(project.description || '');
    setLead(project.lead || 'Varun Tej');
    if (project.environments && project.environments.length > 0) {
      setEnvironments(project.environments);
    }
  });

  const handleAddEnv = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEnvInput.trim()) return;
    const env = newEnvInput.trim();
    if (!environments.includes(env)) {
      setEnvironments(prev => [...prev, env]);
    }
    setNewEnvInput('');
  };

  const handleRemoveEnv = (env: string) => {
    setEnvironments(prev => prev.filter(e => e !== env));
  };

  const handleSaveTechnicalDetails = (e: React.FormEvent) => {
    e.preventDefault();
    const updated: Project = {
      ...project,
      repoUrl: repoUrl.trim(),
      description: description.trim(),
      lead: lead.trim() || loadProfile().name,
      environments,
      updatedAt: new Date().toISOString(),
    };

    persistProject(updated);

    onUpdateProject?.(updated);
    setTechSavedToast(true);
    setTimeout(() => setTechSavedToast(false), 2000);
  };

  return {
    repoUrl,
    setRepoUrl,
    description,
    setDescription,
    lead,
    setLead,
    environments,
    setEnvironments,
    newEnvInput,
    setNewEnvInput,
    techSavedToast,
    handleAddEnv,
    handleRemoveEnv,
    handleSaveTechnicalDetails,
  };
}
