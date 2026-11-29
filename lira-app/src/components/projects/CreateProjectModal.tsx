import type React from 'react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { FolderKanban, Check } from 'lucide-react';
import type { Space } from '../../types/space';
import type { Project } from '../../types/project';
import { useFocusOnMount } from '../../hooks/useFocusOnMount';
import { useCreateProject } from './useCreateProject';
import { ProjectFields, SpaceAssociation } from './CreateProjectParts';

interface CreateProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  spaces: Space[];
  onProjectCreated: (project: Project) => void;
}

export const CreateProjectModal: React.FC<CreateProjectModalProps> = ({ isOpen, onClose, spaces, onProjectCreated }) => {
  const focusRef = useFocusOnMount<HTMLInputElement>();
  const f = useCreateProject(spaces, onClose, onProjectCreated);

  return (
    <Modal isOpen={isOpen} onClose={f.close} title="Create Project" size="lg">
      <form onSubmit={f.handleSubmit} className="p-6 space-y-5">
        <div className="flex items-start gap-3 p-3 bg-lira-blue-light/60 border border-lira-border rounded-xl text-xs text-lira-text">
          <FolderKanban className="w-5 h-5 text-lira-blue flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-lira-blue">Lira Project Architecture</p>
            <p className="text-lira-muted mt-0.5">Projects organize technical initiatives, boards, environments, and team workflows. Each project binds to a Space for issue tracking and storage partitioning.</p>
          </div>
        </div>

        <ProjectFields
          name={f.name} onName={f.changeName} projectKey={f.projectKey} onKey={f.changeKey}
          lead={f.lead} onLead={f.setLead} description={f.description} onDescription={f.setDescription} focusRef={focusRef}
        />

        <SpaceAssociation
          spaces={spaces} projectKey={f.projectKey}
          associationType={f.associationType} onAssociationType={f.setAssociationType}
          selectedSpaceId={f.selectedSpaceId} onSelectedSpaceId={f.setSelectedSpaceId}
          newSpaceIcon={f.newSpaceIcon} onNewSpaceIcon={f.setNewSpaceIcon}
        />

        {f.error && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg p-2.5">{f.error}</p>}

        <div className="flex justify-end items-center gap-3 pt-3 border-t border-lira-border">
          <Button type="button" variant="ghost" onClick={f.close}>Cancel</Button>
          <Button type="submit" variant="primary" loading={f.loading} icon={<FolderKanban className="w-4 h-4" />}>Create Project</Button>
        </div>
      </form>

      {f.savedToast && (
        <div className="fixed bottom-6 right-6 z-[100] flex items-center gap-2 px-4 py-2.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg animate-fade-in pointer-events-none">
          <Check className="w-4 h-4 text-white" /><span>✓ Saved</span>
        </div>
      )}
    </Modal>
  );
};
