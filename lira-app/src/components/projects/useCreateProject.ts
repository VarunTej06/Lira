import { useState, type FormEvent } from 'react';
import { loadProfile } from '../../utils/userPrefs';
import { SPACE_COLOR } from '../../utils/spaceIcon';
import type { Space } from '../../types/space';
import type { Project } from '../../types/project';
import { writeProjects } from '../../hooks/useProjects';
import { createSpace } from '../../hooks/useSpaces';
import { cleanProjectKey, suggestProjectKey } from '../../utils/projectKey';
import { useResetWhen } from '../../hooks/useResetWhen';
import { appStorage } from '../../utils/appStorage';

/** The owner of a new project is the person making it, unless they type another name. */
const defaultOwner = (): string => loadProfile().name;

/** Reads the saved projects (an unreadable list counts as empty). */
function savedProjects(): Project[] {
  try { return JSON.parse(appStorage.get('lira_projects') || '[]'); } catch { return []; }
}

interface NewProjectForm {
  name: string; key: string; description: string; lead: string;
  associationType: 'existing' | 'new'; selectedSpaceId: number; newSpaceIcon: string;
}

/** Builds the project, first creating its own space when the person chose "Create new Space". */
async function createProjectRecord(f: NewProjectForm): Promise<Project> {
  const projectKey = f.key.trim().toUpperCase();
  const spaceId = f.associationType === 'new'
    ? await createSpace({
        name: f.name.trim(), key: projectKey, icon: f.newSpaceIcon, color: SPACE_COLOR,
        description: f.description.trim() || `Dedicated space for project ${f.name.trim()}`,
        createdAt: new Date(), updatedAt: new Date(),
      })
    : f.selectedSpaceId;

  const now = new Date().toISOString();
  return {
    id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: f.name.trim(), key: projectKey, description: f.description.trim(), lead: f.lead.trim() || defaultOwner(), spaceId,
    repoUrl: '', environments: ['Development', 'Staging', 'Production'], category: 'Software Engineering',
    createdAt: now, updatedAt: now,
  };
}

/** The form state of the Create Project dialog, and what happens when it is submitted. */
export function useCreateProject(spaces: Space[], onClose: () => void, onProjectCreated: (project: Project) => void) {
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [keyEdited, setKeyEdited] = useState(false);
  const [description, setDescription] = useState('');
  const [lead, setLead] = useState(defaultOwner);
  const [associationType, setAssociationType] = useState<'existing' | 'new'>('existing');
  const [selectedSpaceId, setSelectedSpaceId] = useState<number>(() => spaces[0]?.id || 1);
  const [newSpaceIcon, setNewSpaceIcon] = useState<string>('rocket');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [savedToast, setSavedToast] = useState(false);

  // Keep the chosen space valid when the list of spaces changes
  useResetWhen([spaces, selectedSpaceId], () => {
    if (spaces.length > 0 && !spaces.some(s => s.id === selectedSpaceId)) setSelectedSpaceId(spaces[0].id || 1);
  });

  const changeName = (value: string) => {
    setName(value);
    if (!keyEdited) setKey(suggestProjectKey(value)); // until the person types their own key
  };
  const changeKey = (value: string) => { setKeyEdited(true); setKey(cleanProjectKey(value)); };

  const resetForm = () => {
    setName(''); setKey(''); setKeyEdited(false); setDescription(''); setLead(defaultOwner());
    setAssociationType('existing'); setSelectedSpaceId(spaces[0]?.id || 1);
    setNewSpaceIcon('rocket'); setError('');
  };
  const close = () => { resetForm(); onClose(); };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Project name is required');
    if (!key.trim()) return setError('Project key is required');

    setLoading(true);
    setError('');
    try {
      const project = await createProjectRecord({ name, key, description, lead, associationType, selectedSpaceId, newSpaceIcon });
      writeProjects([project, ...savedProjects()]);

      onProjectCreated(project);
      setSavedToast(true);
      setTimeout(() => { setSavedToast(false); close(); }, 2000);
    } catch (err: unknown) {
      console.error('Failed to create project:', err);
      setError('Failed to create project. Please check your inputs and try again.');
    } finally {
      setLoading(false);
    }
  };

  return {
    name, projectKey: key, description, setDescription, lead, setLead,
    associationType, setAssociationType, selectedSpaceId, setSelectedSpaceId, newSpaceIcon, setNewSpaceIcon,
    loading, error, savedToast, changeName, changeKey, close, handleSubmit,
  };
}
