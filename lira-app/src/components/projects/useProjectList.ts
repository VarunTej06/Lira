import { useState, useMemo, useCallback } from 'react';
import { isHosted } from '../../utils/edition';
import { filterProjects, type ProjectSort } from '../../utils/projectFilter';
import { DEFAULT_PROJECTS, writeProjects } from '../../hooks/useProjects';
import type { Space } from '../../types/space';
import type { Project } from '../../types/project';
import { appStorage } from '../../utils/appStorage';

/** The saved projects, the overview's search, space filter and sort, and the project currently open inside the overview. */
export function useProjectList(spaces: Space[], onSelectProject?: (project: Project) => void) {
  const [internalSelectedProject, setInternalSelectedProject] = useState<Project | null>(null);

  // Load projects from localStorage `lira_projects`
  const [projects, setProjects] = useState<Project[]>(() => {
    try {
      const raw = appStorage.get('lira_projects');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.error('Failed to parse lira_projects from localStorage', e);
    }
    if (isHosted()) return []; // a new hosted account starts with no sample projects
    const def = DEFAULT_PROJECTS(spaces);
    try { appStorage.set('lira_projects', JSON.stringify(def)); } catch { /* storage unavailable */ }
    return def;
  });

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSpaceFilter, setSelectedSpaceFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<ProjectSort>('recent');

  // Sync to localStorage whenever projects state changes
  const saveProjects = useCallback((updated: Project[]) => {
    setProjects(updated);
    try {
      writeProjects(updated);
    } catch (e) {
      console.error('Failed to save lira_projects', e);
    }
  }, []);

  const handleSelectProject = useCallback((project: Project) => {
    if (onSelectProject) {
      onSelectProject(project);
    } else {
      setInternalSelectedProject(project);
    }
  }, [onSelectProject]);

  const handleProjectCreated = (newProject: Project) => {
    const updated = [newProject, ...projects.filter(p => p.id !== newProject.id)];
    saveProjects(updated);
    handleSelectProject(newProject);
  };

  const handleProjectUpdated = (updated: Project) => {
    const next = projects.map(p => p.id === updated.id ? updated : p);
    saveProjects(next);
    if (internalSelectedProject?.id === updated.id) {
      setInternalSelectedProject(updated);
    }
  };

  const handleProjectDeleted = (projectId: string) => {
    const next = projects.filter(p => p.id !== projectId);
    saveProjects(next);
    setInternalSelectedProject(null);
  };

  // Filtered & sorted projects list for the overview grid
  const filteredProjects = useMemo(() => filterProjects(projects, searchQuery, selectedSpaceFilter, sortBy), [projects, searchQuery, selectedSpaceFilter, sortBy]);

  return {
    projects, filteredProjects, internalSelectedProject, setInternalSelectedProject,
    showCreateModal, setShowCreateModal, searchQuery, setSearchQuery,
    selectedSpaceFilter, setSelectedSpaceFilter, sortBy, setSortBy,
    handleSelectProject, handleProjectCreated, handleProjectUpdated, handleProjectDeleted,
  };
}
