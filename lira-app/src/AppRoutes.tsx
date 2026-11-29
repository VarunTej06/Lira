import { Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { PageBoundary } from './components/common/PageBoundary';
import { NoSpaces } from './components/common/AppPages';
import { PageSkeleton } from './components/common/Skeleton';
import { isHosted } from './utils/edition';
import {
  MindMapsPage, MindMapEditor, StoryBoxesPage, SettingsRoutes, DashboardsPage, ProjectsOverview, SprintsOverview,
  AllTicketsPage, RoadmapsRoute, PAGE_LOADERS,
} from './components/layout/appPages';
import {
  FiltersRoute, ForYouRoute, SprintDetailRoute, ProjectDetailRoute, SpaceRoute, type AppRoutesProps,
} from './components/layout/AppRouteElements';
import { spacePath } from './routes';

/** Every page of the app and the address it lives at. */
export function AppRoutes(p: AppRoutesProps) {
  const navigate = useNavigate();
  useEffect(() => {
    const id = window.setTimeout(() => PAGE_LOADERS.forEach(load => { void load(); }), 1200);
    return () => window.clearTimeout(id);
  }, []);
  const { spaceList, activeSpace, allIssues, everyIssue } = p;
  return (
  <PageBoundary pageKey={p.pageKey}>
    <Suspense fallback={<PageSkeleton />}>
    <Routes>
      <Route path="/" element={activeSpace
        ? <Navigate to={spacePath(activeSpace.key, 'Board')} replace />
        : <NoSpaces onCreate={() => p.onCreateSpace()} />} />

      <Route path="/filters" element={<FiltersRoute {...p} />} />
      <Route path="/for-you" element={<ForYouRoute {...p} />} />

      {isHosted() && <Route path="/settings/*" element={<SettingsRoutes />} />}
      {isHosted() && <Route path="/teams" element={<Navigate to="/settings/users" replace />} />}
      {isHosted() && <Route path="/calls" element={<Navigate to="/settings/calls" replace />} />}
      <Route path="/mindmaps" element={<MindMapsPage />} />
      <Route path="/mindmaps/:mapId" element={<MindMapEditor issues={allIssues} />} />
      <Route path="/storyboxes" element={<StoryBoxesPage issues={allIssues} spaces={spaceList} />} />
      <Route path="/storyboxes/:boxId" element={<StoryBoxesPage issues={allIssues} spaces={spaceList} />} />
      <Route path="/dashboards" element={<DashboardsPage issues={allIssues} spaces={spaceList} onOpenIssue={p.onOpenIssue} />} />
      <Route path="/dashboards/:dashboardId" element={<DashboardsPage issues={allIssues} spaces={spaceList} onOpenIssue={p.onOpenIssue} />} />

      <Route path="/roadmaps" element={<RoadmapsRoute issues={allIssues} spaces={spaceList} />} />
      <Route path="/roadmaps/:roadmapId" element={<RoadmapsRoute issues={allIssues} spaces={spaceList} />} />

      <Route path="/sprints" element={
        <SprintsOverview
          spaces={spaceList}
          issues={allIssues}
          onOpenSprint={(key) => navigate(`/sprints/${key}`)}
          onCreateSprint={() => p.onCreateSprint()}
          onOpenAllTickets={() => navigate('/tickets')}
        />} />
      <Route path="/sprints/:sprintKey" element={<SprintDetailRoute {...p} />} />

      <Route path="/tickets" element={
        <AllTicketsPage spaces={spaceList} issues={allIssues} onIssueClick={p.onOpenIssue} onOpenSprints={() => navigate('/sprints')} />} />

      <Route path="/projects" element={
        <ProjectsOverview
          spaces={spaceList}
          issues={everyIssue}
          onSelectProject={(project) => navigate(`/projects/${encodeURIComponent(project.id)}`)}
          onSelectSpace={p.onOpenSpaceBoard}
          onIssueClick={p.onOpenIssue}
          onAddIssue={p.onAddIssue}
        />} />
      <Route path="/projects/:projectId" element={<ProjectDetailRoute {...p} />} />

      <Route path="/space/:spaceKey/*" element={<SpaceRoute {...p} />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  </PageBoundary>
  );
}
