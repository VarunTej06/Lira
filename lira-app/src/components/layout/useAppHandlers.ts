import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, type NavigateFunction } from 'react-router-dom';
import { useProjects } from '../../hooks/useProjects';
import { removeProjectData } from '../../hooks/projectCleanup';
import { useResetWhen } from '../../hooks/useResetWhen';
import { parsePath, tabOf, titleOf, type AppRoute } from '../../routes';
import type { Project } from '../../types/project';
import type { Space } from '../../types/space';

/** The browser tab title follows the page, and the sidebar folds away on the Filters page. */
export function useShellEffects(route: AppRoute, setSidebarCollapsed: (collapsed: boolean) => void) {
  useEffect(() => { document.title = `${titleOf(route)} · Liraspaces`; }, [route]);
  useResetWhen([route.kind], () => { if (route.kind === 'filters') setSidebarCollapsed(true); });
}

/** The projects, the one open in the URL, and deleting one (its saved settings and team go; its tickets stay in the space). */
export function useProjectActions(spaces: Space[], route: AppRoute, navigate: NavigateFunction) {
  const projects = useProjects(spaces);
  const selectedProject: Project | undefined = route.kind === 'projects' && route.projectId ? projects.find(p => p.id === route.projectId) : undefined;
  const handleDeleteProject = useCallback((projectId: string) => {
    if (!removeProjectData(projectId)) console.error('Failed to remove project');
    if (route.kind === 'projects' && route.projectId === projectId) navigate('/projects');
  }, [route, navigate]);
  return { projects, selectedProject, handleDeleteProject };
}

/** The sprint filter of the space pages, and the filter preset chosen in the top bar, which opens the Filters page with it applied. */
export function useFilterState(navigate: NavigateFunction) {
  const [filterPreset, setFilterPreset] = useState<string | null>(null);
  const [sprintFilter, setSprintFilter] = useState<string>('all');
  const handleApplyFilter = useCallback((preset: string) => { setFilterPreset(preset); navigate('/filters'); }, [navigate]);
  return { filterPreset, setFilterPreset, sprintFilter, setSprintFilter, handleApplyFilter };
}

/** The page the address bar points at, its tab, and the key that resets the page boundary when the page changes. */
export function useAppRoute() {
  const location = useLocation();
  const route = useMemo(() => parsePath(location.pathname), [location.pathname]);
  const pageKey = route.kind === 'space' ? `space:${route.spaceKey}` : route.kind;
  return { route, activeTab: tabOf(route), pageKey };
}
