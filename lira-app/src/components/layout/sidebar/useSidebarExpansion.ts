import { useState } from 'react';
import { useSectionState } from './sectionState';

/** Which sidebar sections are expanded (the first three are remembered between visits). */
export function useSidebarExpansion() {
  const [spacesExpanded, setSpacesExpanded] = useSectionState('spaces', true);
  const [projectsExpanded, setProjectsExpanded] = useSectionState('projects', true);
  const [sprintsExpanded, setSprintsExpanded] = useSectionState('sprints', true);
  const [showAllSprints, setShowAllSprints] = useState(false);
  const [hiddenSpacesExpanded, setHiddenSpacesExpanded] = useState(true);
  const [archivedSpacesExpanded, setArchivedSpacesExpanded] = useState(false);
  return { spacesExpanded, setSpacesExpanded, projectsExpanded, setProjectsExpanded, sprintsExpanded, setSprintsExpanded, showAllSprints, setShowAllSprints, hiddenSpacesExpanded, setHiddenSpacesExpanded, archivedSpacesExpanded, setArchivedSpacesExpanded };
}
