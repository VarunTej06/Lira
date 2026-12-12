import { Suspense, useEffect } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { lazyNamed } from '../../utils/lazyNamed';
import { DialogHost } from '../common/dialogs';
import { SavedToastHost } from '../common/SavedToast';
import { ToastsHost } from '../common/Toasts';
import { LinkMenuHost } from '../common/LinkMenu';
import { DashboardScheduler } from '../dashboards/DashboardScheduler';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { CreateSpaceModal } from '../board/CreateSpaceModal';
import { CreateSprintModal } from '../sprints/CreateSprintModal';
import { CreateProjectModal } from '../projects/CreateProjectModal';
import { IssueCrashFallback } from '../../AppParts';
import { AppShortcuts } from '../shortcuts/AppShortcuts';
import { db } from '../../db/db';
import { askReauth } from '../../services/askReauth';
import { setReauthPrompter } from '../../services/sessionGuard';
import { spacePath } from '../../routes';
import { spaceForCreate } from '../../utils/createIssueSpace';
import type { useCreateIssueDialog } from '../../hooks/useCreateIssueDialog';
import type { useIssuePopup } from '../../hooks/useIssuePopup';
import type { Issue } from '../../types/issue';
import type { Project } from '../../types/project';
import type { Space } from '../../types/space';

// The ticket popup, the create dialog and Viva hold the rich text editor and the chat: they load after the first screen
const IssueDetailModal = lazyNamed(() => import('../issue/IssueDetailModal'), 'IssueDetailModal');
const CreateIssueModal = lazyNamed(() => import('../issue/CreateIssueModal'), 'CreateIssueModal');
const AppCommandPalette = lazyNamed(() => import('../command/AppCommandPalette'), 'AppCommandPalette');
const VivaAIChatbot = lazyNamed(() => import('../ai/VivaAIChatbot'), 'VivaAIChatbot');

export interface AppDialogsState {
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  showCreateSpace: boolean;
  setShowCreateSpace: (open: boolean) => void;
  editingSpace: Space | null;
  setEditingSpace: (space: Space | null) => void;
  showCreateSprint: boolean;
  setShowCreateSprint: (open: boolean) => void;
  showCreateProject: boolean;
  setShowCreateProject: (open: boolean) => void;
  showAIChatbot: boolean;
  setShowAIChatbot: (open: boolean | ((open: boolean) => boolean)) => void;
}

interface AppDialogsProps {
  dialogs: AppDialogsState;
  navigate: NavigateFunction;
  createIssue: ReturnType<typeof useCreateIssueDialog>;
  popup: ReturnType<typeof useIssuePopup>;
  spaceList: Space[];
  activeSpace: Space | undefined;
  selectedProject: Project | undefined;
  projects: Project[];
  allIssues: Issue[];
  everyIssue: Issue[];
  globalSprintKeys: string[];
  openIssue: (issue: Issue) => void;
  expandSidebar: () => void;
}

/** Everything that opens over the page: dialogs, toasts, link menu, the dashboard scheduler, keyboard shortcuts, command palette, ticket popup, create dialogs and the Viva chat. */
export function AppDialogs({ dialogs: d, navigate, createIssue, popup, spaceList, activeSpace, selectedProject, projects, allIssues, everyIssue, globalSprintKeys, openIssue, expandSidebar }: AppDialogsProps) {
  const createTicket = () => createIssue.open('todo', { chooseSpace: true });
  useEffect(() => { setReauthPrompter(askReauth); return () => { setReauthPrompter(null); }; }, []); // the dialog for a sensitive action the server wants re-checked
  return (
    <>
      <DialogHost />
      <SavedToastHost />
      <ToastsHost onView={ticketId => { const issue = everyIssue.find(i => i.id === ticketId); if (issue) openIssue(issue); }} />
      <LinkMenuHost />
      <DashboardScheduler issues={allIssues} spaces={spaceList} />
      <AppShortcuts onCreate={createTicket} onBoard={() => { if (activeSpace) navigate(spacePath(activeSpace.key, 'Board')); }} />

    <Suspense fallback={null}>
      {d.paletteOpen && (
        <AppCommandPalette data={{ spaces: spaceList, projects, sprintKeys: globalSprintKeys, issues: everyIssue }} onClose={() => d.setPaletteOpen(false)}
          actions={{ go: navigate, openIssue, createTicket, createIn: (type, spaceId) => createIssue.open('todo', { spaceId, type }), createSpace: () => d.setShowCreateSpace(true) }} />
      )}
      {/* Issue detail modal */}
      <ErrorBoundary fallback={<IssueCrashFallback onClose={popup.closeModal} />}>
        {popup.selectedIssue && (
          <IssueDetailModal issue={popup.selectedIssue} parentIssue={popup.parentIssue} onClose={popup.closeModal} onNavigateToIssue={popup.navigateToIssue} />
        )}
      </ErrorBoundary>

      <CreateIssueModal
        isOpen={createIssue.isOpen}
        onClose={createIssue.close}
        space={spaceForCreate(spaceList, activeSpace, createIssue.spaceId, selectedProject?.spaceId)}
        spaces={spaceList}
        chooseSpace={createIssue.chooseSpace}
        defaultSprint={createIssue.sprint}
        defaultType={createIssue.type}
        defaultStatus={createIssue.status}
      />

      <CreateSprintModal
        isOpen={d.showCreateSprint}
        onClose={() => d.setShowCreateSprint(false)}
        existingKeys={globalSprintKeys}
        spaces={spaceList}
        onCreated={(key) => navigate(`/sprints/${key}`)}
      />

      <CreateProjectModal
        isOpen={d.showCreateProject}
        onClose={() => d.setShowCreateProject(false)}
        spaces={spaceList}
        onProjectCreated={(project) => navigate(`/projects/${encodeURIComponent(project.id)}`)}
      />

      <CreateSpaceModal
        isOpen={d.showCreateSpace}
        editingSpace={d.editingSpace}
        onClose={() => { d.setShowCreateSpace(false); d.setEditingSpace(null); }}
        onCreated={async (id: number) => {
          const created = await db.spaces.get(id); // the space list may not have caught up yet
          if (created) { expandSidebar(); navigate(spacePath(created.key, 'Board')); }
        }}
      />

      {/* Viva AI: bottom-right chatbot with full read and write access */}
      <VivaAIChatbot
        isOpen={d.showAIChatbot}
        onClose={() => d.setShowAIChatbot(false)}
        onToggle={() => d.setShowAIChatbot(v => !v)}
        activeSpace={activeSpace}
        spaces={spaceList}
        onSelectIssue={openIssue}
      />
    </Suspense>
    </>
  );
}
