import type React from 'react';
import { ProjectsHeader, ProjectsToolbar, ProjectsEmpty } from './ProjectsOverviewParts';
import { CreateProjectModal } from './CreateProjectModal';
import { ProjectCard } from './ProjectCard';
import { useProjectList } from './useProjectList';
import { ProjectDetailView } from './ProjectDetailView';
import type { Space } from '../../types/space';
import type { Issue } from '../../types/issue';
import type { Project } from '../../types/project';

interface ProjectsOverviewProps {
  spaces: Space[];
  issues: Issue[];
  selectedProjectId?: string | null;
  onSelectProject?: (project: Project) => void;
  onSelectSpace?: (spaceId: number) => void;
  onIssueClick?: (issue: Issue) => void;
  onAddIssue?: (status: string) => void;
}


export const ProjectsOverview: React.FC<ProjectsOverviewProps> = ({
  spaces,
  issues,
  onSelectProject,
  onSelectSpace,
  onIssueClick,
  onAddIssue,
}) => {
  const {
    projects, filteredProjects, internalSelectedProject, setInternalSelectedProject,
    showCreateModal, setShowCreateModal, searchQuery, setSearchQuery,
    selectedSpaceFilter, setSelectedSpaceFilter, sortBy, setSortBy,
    handleSelectProject, handleProjectCreated, handleProjectUpdated, handleProjectDeleted,
  } = useProjectList(spaces, onSelectProject);

  // If no external onSelectProject is provided and a project is selected internally, render ProjectDetailView
  if (!onSelectProject && internalSelectedProject) {
    const activeProjectSpace = spaces.find(s => s.id === internalSelectedProject.spaceId) || spaces.find(s => s.key === internalSelectedProject.key);
    return (
      <ProjectDetailView
        project={internalSelectedProject}
        space={activeProjectSpace}
        issues={issues}
        onBack={() => setInternalSelectedProject(null)}
        onUpdateProject={handleProjectUpdated}
        onDeleteProject={handleProjectDeleted}
        onIssueClick={onIssueClick}
        onAddIssue={onAddIssue}
        onSwitchToSpace={onSelectSpace}
      />
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-lira-bg font-sans">
      <ProjectsHeader total={projects.length} onCreate={() => setShowCreateModal(true)} />

      <ProjectsToolbar
        spaces={spaces}
        searchQuery={searchQuery}
        onSearch={setSearchQuery}
        spaceFilter={selectedSpaceFilter}
        onSpaceFilter={setSelectedSpaceFilter}
        sortBy={sortBy}
        onSort={setSortBy}
      />

      {/* ── Main Projects Grid ── */}
      <div className="p-8 max-w-7xl mx-auto w-full flex-1">
        {filteredProjects.length === 0 ? (
          <ProjectsEmpty
            filtered={Boolean(searchQuery || selectedSpaceFilter !== 'all')}
            onClear={() => { setSearchQuery(''); setSelectedSpaceFilter('all'); }}
            onCreate={() => setShowCreateModal(true)}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProjects.map(project => <ProjectCard key={project.id} project={project} spaces={spaces} issues={issues} onOpen={handleSelectProject} />)}
          </div>
        )}
      </div>

      {/* Create Project Modal */}
      <CreateProjectModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        spaces={spaces}
        onProjectCreated={handleProjectCreated}
      />
    </div>
  );
};
