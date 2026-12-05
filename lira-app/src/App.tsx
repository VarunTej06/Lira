import { paintTheme } from './utils/theme';
import { useState } from 'react';
import { useGuardedNavigate } from './hooks/useGuardedNavigate';
import { AppRoutes } from './AppRoutes';
import { TopNavigation } from './components/layout/TopNavigation';
import { AppSidebar } from './components/layout/AppSidebar';
import { AppDialogs } from './components/layout/AppDialogs';
import { useAppDialogs } from './components/layout/useAppDialogs';
import { useAppIssues } from './components/layout/useAppIssues';
import { useIssuePopup } from './hooks/useIssuePopup';
import { useAppStartup } from './hooks/useAppStartup';
import { useAppNavigation } from './hooks/useAppNavigation';
import { useCreateIssueDialog } from './hooks/useCreateIssueDialog';
import { StartupScreen } from './AppParts';
import { useSpaces } from './hooks/useSpaces';
import { useActiveSpace, useSpacePrefs } from './hooks/useSpacePrefs';
import { useAppRoute, useFilterState, useProjectActions, useShellEffects } from './components/layout/useAppHandlers';

// Show the saved theme before the first render, so the page never flashes in the wrong colours
if (typeof window !== 'undefined') paintTheme();

export default function App() {
  const navigate = useGuardedNavigate();
  const { route, activeTab, pageKey } = useAppRoute();

  const spaces = useSpaces();
  const initialized = useAppStartup();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // The space shown now comes from the URL (/space/<KEY>/...). On other pages the last space you used is remembered,
  // so "Create" and the sidebar still know where you were.
  const { routeSpace, activeSpace } = useActiveSpace(route, spaces);
  useShellEffects(route, setSidebarCollapsed);

  const prefs = useSpacePrefs();

  const { handleSelectSpace, openSpaceBoard, goTab } = useAppNavigation({ route, navigate, spaces, activeSpace, setSidebarCollapsed });

  const createIssue = useCreateIssueDialog();
  const dialogs = useAppDialogs();
  const { filterPreset, setFilterPreset, sprintFilter, setSprintFilter, handleApplyFilter } = useFilterState(navigate);
  const { projects, selectedProject, handleDeleteProject } = useProjectActions(spaces || [], route, navigate);

  const { allIssues, issues, everyIssue, spaceSprintKeys, globalSprintKeys, globalSprintCounts } = useAppIssues(activeSpace?.id, sprintFilter);

  // The ticket popup lives in the URL (?issue=LIRA-12)
  const popup = useIssuePopup(allIssues);

  if (!initialized) return <StartupScreen />;

  const spaceList = spaces || [];

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-app-frame font-sans">
      <TopNavigation
        onCreateIssue={() => createIssue.open('todo', { chooseSpace: true })}
        issues={everyIssue}
        spaces={spaceList}
        onSelectIssue={popup.openIssue}
        onApplyFilter={handleApplyFilter}
        onNavigateToFilters={() => navigate('/filters')}
      />

      <div className="flex flex-1 overflow-hidden">
        <AppSidebar
          route={route} activeTab={activeTab} navigate={navigate} spaces={spaceList} activeSpaceId={activeSpace?.id}
          projects={projects} allIssues={allIssues} sprintKeys={globalSprintKeys} sprintCounts={globalSprintCounts}
          collapsed={sidebarCollapsed} setCollapsed={setSidebarCollapsed}
          {...prefs} dialogs={dialogs} onSpaceSelect={handleSelectSpace} onDeleteProject={handleDeleteProject}
        />

        <main className="flex-1 min-w-0 flex flex-col overflow-hidden my-2 mr-2 ml-2 rounded-2xl border border-lira-border bg-lira-bg">
          <AppRoutes
            route={route} pageKey={pageKey} spaceList={spaceList} activeSpace={activeSpace} routeSpace={routeSpace}
            projects={projects} selectedProject={selectedProject} allIssues={allIssues} everyIssue={everyIssue} issues={issues}
            spaceSprintKeys={spaceSprintKeys} sprintFilter={sprintFilter} onSprintFilterChange={setSprintFilter}
            filterPreset={filterPreset} onClearPreset={() => setFilterPreset(null)}
            hiddenSpaceIds={prefs.hiddenSpaceIds} archivedSpaceIds={prefs.archivedSpaceIds} onToggleHide={prefs.toggleHideSpace} onToggleArchive={prefs.toggleArchiveSpace}
            onEditSpace={dialogs.openEditSpace}
            onCreateSpace={() => dialogs.setShowCreateSpace(true)} onCreateSprint={() => dialogs.setShowCreateSprint(true)}
            onExpandSidebar={() => setSidebarCollapsed(false)}
            onOpenIssue={popup.openIssue} onOpenSpaceBoard={openSpaceBoard} onAddIssue={createIssue.open} onDeleteProject={handleDeleteProject} onTab={goTab}
          />
        </main>
      </div>

      <AppDialogs
        dialogs={dialogs} navigate={navigate} allIssues={allIssues} createIssue={createIssue} popup={popup} spaceList={spaceList} activeSpace={activeSpace}
        selectedProject={selectedProject} projects={projects} everyIssue={everyIssue} globalSprintKeys={globalSprintKeys}
        openIssue={popup.openIssue} expandSidebar={() => setSidebarCollapsed(false)}
      />
    </div>
  );
}
