import type { Project } from '../../../types/project';
import { useTechnicalForm } from './useTechnicalForm';
import { useProjectSettings } from './useProjectSettings';

/** The technical-details form and the settings (workflow states, custom fields). Kept in the parent so edits survive switching tabs. */
export function useProjectForms(
  project: Project,
  onUpdateProject?: (updated: Project) => void,
  onDeleteProject?: (projectId: string) => void,
) {
  return { ...useTechnicalForm(project, onUpdateProject), ...useProjectSettings(project, onDeleteProject) };
}

export type ProjectForms = ReturnType<typeof useProjectForms>;
