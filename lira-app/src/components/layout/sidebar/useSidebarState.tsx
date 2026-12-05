import { useState } from 'react';
import type { Space } from '../../../types/space';
import type { Project } from '../../../types/project';
import { currentSprintKey } from '../../../utils/sprintUtils';
import { isGlobalTab } from '../../../routes';
import { loadSidebarConfig, type SidebarConfig } from '../sidebarConfig';
import { prevOf } from './sectionState';
import { useSidebarExpansion } from './useSidebarExpansion';
import { useSpaceRowActions } from './useSpaceRowActions';
import { useActiveIndicator } from './useActiveIndicator';
import { buildNavItemDefs } from './navItemDefs';
import { useSidebarMenus } from './useSidebarMenus';
import { appStorage } from '../../../utils/appStorage';

export interface LeftSidebarProps {
  spaces: Space[];
  activeSpaceId: number | undefined;
  onSpaceSelect: (id: number) => void;
  onCreateSpace: () => void;
  onEditSpace?: (space: Space) => void;
  onNavigateToFilters?: () => void;
  /** Opens the Filters page with one saved filter applied (a pinned filter). */
  onOpenSavedFilter?: (id: string) => void;
  onNavigateToDashboards?: () => void;
  onNavigateToMindMaps?: () => void;
  onNavigateToStoryBoxes?: () => void;
  onNavigateToRoadmaps?: () => void;
  onNavigateToTeams?: () => void;
  onNavigateToList?: () => void;
  onNavigateToCalendar?: () => void;
  onNavigateToProjects?: () => void;
  onNavigateToSprints?: () => void;
  onNavigateToForYou?: () => void;
  projects?: Project[];
  activeProjectId?: string;
  onSelectProject?: (project: Project) => void;
  onCreateProject?: () => void;
  sprintKeys?: string[];
  sprintCounts?: Record<string, { done: number; total: number }>;
  activeSprint?: string;
  onSelectSprint?: (key: string) => void;
  onCreateSprint?: () => void;
  onDeleteProject?: (project: Project) => void;
  onDeleteSprint?: (key: string) => void;
  onNavigateToAllTickets?: () => void;
  sidebarCollapsed?: boolean;
  setSidebarCollapsed?: (collapsed: boolean) => void;
  activeTab?: string;
  hiddenSpaceIds?: number[];
  archivedSpaceIds?: number[];
  onToggleHideSpace?: (spaceId: number) => void;
  onToggleArchiveSpace?: (spaceId: number) => void;
  onUnhideAllSpaces?: () => void;
}

/** All of the sidebar's state and handlers. The parts of the sidebar (rail, navigation, sections...) read from this. */
export function useSidebarState(props: LeftSidebarProps) {
  const {
    spaces, activeSpaceId, onSpaceSelect, projects = [], activeProjectId, sprintKeys = [], sprintCounts = {}, activeSprint,
    sidebarCollapsed = false, setSidebarCollapsed, activeTab, hiddenSpaceIds = [], archivedSpaceIds = [],
  } = props;
  const [internalCollapsed, setInternalCollapsed] = useState<boolean>(
    () => appStorage.get('lira_sidebar_collapsed') === 'true'
  );
  const isCollapsed = setSidebarCollapsed !== undefined ? sidebarCollapsed : internalCollapsed;
  const [isRotating, setIsRotating] = useState(false);
  const expansion = useSidebarExpansion();
  const { spacesExpanded, projectsExpanded, sprintsExpanded, showAllSprints } = expansion;
  const menus = useSidebarMenus();
  const { setOpenMenuId } = menus;
  const { starredIds, setStarredIds, toggleStar, handleDelete } = useSpaceRowActions(setOpenMenuId);
  const [showCustomiseModal, setShowCustomiseModal] = useState(false);

  // Sidebar layout (which items are shown and in what order), edited in the Customise dialog
  const [sidebarConfig, setSidebarConfig] = useState<SidebarConfig>(loadSidebarConfig);

  /** Collapses or expands the sidebar, remembers it, and spins the toggle icon briefly. */
  const setCollapsedTo = (collapsed: boolean) => {
    setIsRotating(true);
    appStorage.set('lira_sidebar_collapsed', String(collapsed));
    if (setSidebarCollapsed) setSidebarCollapsed(collapsed); else setInternalCollapsed(collapsed);
    setTimeout(() => setIsRotating(false), 300);
  };
  const collapse = () => setCollapsedTo(true);
  const expand = () => setCollapsedTo(false);

  const handleSpaceClick = (id: number) => {
    setOpenMenuId(null);
    onSpaceSelect(id);
    if (isGlobalTab(activeTab ?? '')) {
      if (setSidebarCollapsed) setSidebarCollapsed(false); else setInternalCollapsed(false);
    }
  };

  const handleSaveConfig = (cfg: SidebarConfig) => {
    setSidebarConfig(cfg);
  };

  const navItemDefs = buildNavItemDefs(props);
  const isKeyVisible = (key: string): boolean => sidebarConfig.visibility[key] !== false;
  const visibleNavKeys = sidebarConfig.navOrder.filter(k => navItemDefs[k] && isKeyVisible(k));
  const visibleSectionKeys = sidebarConfig.sectionOrder.filter(isKeyVisible);
  const collapsedShortcuts = visibleNavKeys.slice(0, 6);

  const curSprint = currentSprintKey();
  const visibleSprintKeys = showAllSprints
    ? [...sprintKeys].reverse()
    : sprintKeys.filter(k => k >= prevOf(curSprint)).reverse().slice(0, 6);

  const hiddenIds = new Set(hiddenSpaceIds);
  const archivedIds = new Set(archivedSpaceIds);
  const visibleSpaces = spaces.filter(s => s.id && !hiddenIds.has(s.id) && !archivedIds.has(s.id));
  const hiddenSpaces = spaces.filter(s => s.id && hiddenIds.has(s.id));
  const archivedSpaces = spaces.filter(s => s.id && archivedIds.has(s.id));

  const inSpaceView = !isGlobalTab(activeTab ?? '');
  const measureKey = [activeTab, activeSpaceId, activeProjectId, activeSprint, spacesExpanded, projectsExpanded, sprintsExpanded, isCollapsed, spaces.length, projects.length, sprintKeys.length, showAllSprints, hiddenSpaceIds.length, archivedSpaceIds.length].join('|');
  const { panelRef, indicator, indicatorAnimated } = useActiveIndicator(measureKey, isCollapsed);

  return {
    ...props, ...menus, ...expansion,
    projects, sprintKeys, sprintCounts, sidebarCollapsed, hiddenSpaceIds, archivedSpaceIds,
    internalCollapsed, setInternalCollapsed, isCollapsed, isRotating, setIsRotating,
    starredIds, setStarredIds, showCustomiseModal, setShowCustomiseModal, sidebarConfig, setSidebarConfig,
    collapse, expand, handleSpaceClick, handleSaveConfig, toggleStar, handleDelete,
    navItemDefs, isKeyVisible, visibleNavKeys, visibleSectionKeys, collapsedShortcuts,
    curSprint, visibleSprintKeys, visibleSpaces, hiddenSpaces, archivedSpaces, inSpaceView,
    panelRef, indicator, indicatorAnimated, measureKey,
  };
}

export type SidebarState = ReturnType<typeof useSidebarState>;
