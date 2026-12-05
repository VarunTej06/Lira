import type { NavigateFunction } from 'react-router-dom';
import { LeftSidebar } from './LeftSidebar';
import type { AppDialogsState } from './AppDialogs';
import { deleteSprint } from '../../utils/sprintUtils';
import type { AppRoute } from '../../routes';
import type { Project } from '../../types/project';
import type { Space } from '../../types/space';
import type { Issue } from '../../types/issue';

interface AppSidebarProps {
  route: AppRoute;
  activeTab: string;
  navigate: NavigateFunction;
  spaces: Space[];
  activeSpaceId: number | undefined;
  projects: Project[];
  allIssues: Issue[];
  sprintKeys: string[];
  sprintCounts: Record<string, { done: number; total: number }>;
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  hiddenSpaceIds: number[];
  archivedSpaceIds: number[];
  toggleHideSpace: (id: number) => void;
  toggleArchiveSpace: (id: number) => void;
  unhideAllSpaces: () => void;
  onSpaceSelect: (id: number) => void;
  dialogs: AppDialogsState & { openEditSpace: (space: Space) => void };
  onDeleteProject: (projectId: string) => void;
}

/** The left sidebar wired to the app: every link goes through the router, and deleting an open project or sprint leaves its page. */
export function AppSidebar(p: AppSidebarProps) {
  const { route, navigate } = p;
  return (
    <LeftSidebar
      spaces={p.spaces}
      activeSpaceId={p.activeSpaceId}
      onSpaceSelect={p.onSpaceSelect}
      onCreateSpace={() => p.dialogs.setShowCreateSpace(true)}
      onNavigateToDashboards={() => navigate('/dashboards')}
      onNavigateToMindMaps={() => navigate('/mindmaps')}
      onNavigateToStoryBoxes={() => navigate('/storyboxes')}
      onNavigateToProjects={() => navigate('/projects')}
      onNavigateToSprints={() => navigate('/sprints')}
      onNavigateToRoadmaps={() => navigate('/roadmaps')}
      onNavigateToForYou={() => navigate('/for-you')}
      onNavigateToAllTickets={() => navigate('/tickets')}
      onOpenSavedFilter={id => navigate(`/filters?saved=${encodeURIComponent(id)}`)}
      projects={p.projects}
      activeProjectId={route.kind === 'projects' ? route.projectId : undefined}
      onSelectProject={(project) => navigate(`/projects/${encodeURIComponent(project.id)}`)}
      onCreateProject={() => p.dialogs.setShowCreateProject(true)}
      sprintKeys={p.sprintKeys}
      sprintCounts={p.sprintCounts}
      activeSprint={route.kind === 'sprints' ? route.sprintKey : undefined}
      onSelectSprint={(key) => navigate(`/sprints/${key}`)}
      onCreateSprint={() => p.dialogs.setShowCreateSprint(true)}
      onDeleteProject={project => p.onDeleteProject(project.id)}
      onDeleteSprint={key => { void deleteSprint(key, p.allIssues); if (route.kind === 'sprints' && route.sprintKey === key) navigate('/sprints'); }}
      sidebarCollapsed={p.collapsed}
      setSidebarCollapsed={p.setCollapsed}
      activeTab={p.activeTab}
      hiddenSpaceIds={p.hiddenSpaceIds}
      archivedSpaceIds={p.archivedSpaceIds}
      onToggleHideSpace={p.toggleHideSpace}
      onToggleArchiveSpace={p.toggleArchiveSpace}
      onUnhideAllSpaces={p.unhideAllSpaces}
      onEditSpace={p.dialogs.openEditSpace}
    />
  );
}
