import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { NotFound } from '../common/PageBoundary';
import { SpaceView } from '../space/SpaceView';
import { spacePath, type AppRoute } from '../../routes';
import type { Project } from '../../types/project';
import type { Space } from '../../types/space';
import type { Issue } from '../../types/issue';
import { must } from '../../utils/must';
import { savedFilterPreset } from '../../utils/savedFilters';
import { FiltersPage, ForYouPage, ProjectDetailView, SprintsPage } from './appPages';

export type AddIssue = (status: string, opts?: { sprint?: string; spaceId?: number; chooseSpace?: boolean }) => void;

export interface AppRoutesProps {
  route: AppRoute;
  pageKey: string;
  spaceList: Space[];
  activeSpace: Space | undefined;
  routeSpace: Space | undefined;
  projects: Project[];
  selectedProject: Project | undefined;
  /** Every ticket (empty until loaded), the same or the open space's tickets as a fallback, and the open space's tickets after the sprint filter. */
  allIssues: Issue[];
  everyIssue: Issue[];
  issues: Issue[];
  spaceSprintKeys: string[];
  sprintFilter: string;
  onSprintFilterChange: (sprint: string) => void;
  filterPreset: string | null;
  onClearPreset: () => void;
  hiddenSpaceIds: number[];
  archivedSpaceIds: number[];
  onToggleHide: (id: number) => void;
  onToggleArchive: (id: number) => void;
  onEditSpace: (space: Space) => void;
  onCreateSpace: () => void;
  onCreateSprint: () => void;
  onExpandSidebar: () => void;
  onOpenIssue: (issue: Issue) => void;
  onOpenSpaceBoard: (id: number) => void;
  onAddIssue: AddIssue;
  onDeleteProject: (id: string) => void;
  onTab: (tab: string) => void;
}

export function FiltersRoute(p: AppRoutesProps) {
  const navigate = useNavigate();
  const { activeSpace } = p;
  const saved = useSearchParams()[0].get('saved'); // a pinned filter opened from the sidebar: /filters?saved=<id>
  return (
    <FiltersPage
      issues={p.everyIssue}
      spaces={p.spaceList}
      onSelectIssue={p.onOpenIssue}
      onSelectSpace={p.onOpenSpaceBoard}
      onBackToBoard={() => { p.onExpandSidebar(); if (activeSpace) navigate(spacePath(activeSpace.key, 'Board')); else navigate('/'); }}
      initialPreset={saved ? savedFilterPreset(saved) : p.filterPreset}
      onClearPreset={() => { if (saved) navigate('/filters', { replace: true }); p.onClearPreset(); }}
    />
  );
}

export function ForYouRoute(p: AppRoutesProps) {
  const navigate = useNavigate();
  return (
    <ForYouPage
      spaces={p.spaceList}
      issues={p.allIssues}
      projects={p.projects}
      onIssueClick={p.onOpenIssue}
      onOpenSpace={p.onOpenSpaceBoard}
      onOpenProject={(project) => navigate(`/projects/${encodeURIComponent(project.id)}`)}
      onOpenSprint={(key) => navigate(`/sprints/${key}`)}
      onCreateIssue={() => p.onAddIssue('todo', { chooseSpace: true })}
    />
  );
}

export function SprintDetailRoute(p: AppRoutesProps) {
  const navigate = useNavigate();
  const { route } = p;
  if (route.kind !== 'sprints' || !route.sprintKey) return <Navigate to="/sprints" replace />;
  return (
    <SprintsPage
      spaces={p.spaceList}
      issues={p.allIssues}
      onIssueClick={p.onOpenIssue}
      onAddIssue={(status, opts) => p.onAddIssue(status, { ...opts, chooseSpace: !opts?.spaceId })}
      onOpenAllTickets={() => navigate('/tickets')}
      focusSprint={route.sprintKey}
      onBack={() => navigate('/sprints')}
      onCreateSprint={() => p.onCreateSprint()}
      onOpenSpace={p.onOpenSpaceBoard}
    />
  );
}

export function ProjectDetailRoute(p: AppRoutesProps) {
  const navigate = useNavigate();
  const { selectedProject, spaceList } = p;
  if (!selectedProject) return <NotFound what="This project" backTo="/projects" backLabel="All projects" />;
  return (
    <ProjectDetailView
      project={selectedProject}
      space={spaceList.find(s => s.id === selectedProject.spaceId) || spaceList.find(s => s.key === selectedProject.key)}
      issues={p.everyIssue}
      onBack={() => navigate('/projects')}
      onUpdateProject={() => { /* projects are saved by the detail view; the list below re-reads them */ }}
      onDeleteProject={p.onDeleteProject}
      onIssueClick={p.onOpenIssue}
      onAddIssue={p.onAddIssue}
      onSwitchToSpace={p.onOpenSpaceBoard}
    />
  );
}

export function SpaceRoute(p: AppRoutesProps) {
  const navigate = useNavigate();
  const { route, activeSpace, routeSpace } = p;
  if (!activeSpace || !routeSpace || route.kind !== 'space') {
    return <NotFound what={`The space ${route.kind === 'space' ? route.spaceKey : ''}`} backTo="/" backLabel="Go to your last space" />;
  }
  const spaceId = must(routeSpace.id);
  return (
    <SpaceView
      space={routeSpace}
      spaces={p.spaceList}
      tab={route.tab}
      onTabChange={p.onTab}
      issues={p.issues}
      allIssues={p.allIssues}
      sprintKeys={p.spaceSprintKeys}
      sprintFilter={p.sprintFilter}
      onSprintFilterChange={p.onSprintFilterChange}
      onIssueClick={p.onOpenIssue}
      onAddIssue={p.onAddIssue}
      onOpenAllTickets={() => navigate('/tickets')}
      isHidden={p.hiddenSpaceIds.includes(spaceId)}
      isArchived={p.archivedSpaceIds.includes(spaceId)}
      onToggleHide={() => p.onToggleHide(spaceId)}
      onToggleArchive={() => p.onToggleArchive(spaceId)}
      onEditSpace={() => p.onEditSpace(routeSpace)}
    />
  );
}
