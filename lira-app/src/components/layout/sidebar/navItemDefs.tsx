import type React from 'react';
import { User, FolderKanban, CalendarClock, Ticket, Map as MapIcon, LayoutDashboard, Network, Layers } from 'lucide-react';
import type { LeftSidebarProps } from './useSidebarState';

export type NavItemDef = { label: string; icon: React.ReactNode; tab?: string; action: () => void };

/** Navigation items (the order and visibility come from the sidebar settings). */
export function buildNavItemDefs(props: LeftSidebarProps): Record<string, NavItemDef> {
  const { onNavigateToForYou, onNavigateToProjects, onNavigateToSprints, onNavigateToAllTickets, onNavigateToRoadmaps, onNavigateToDashboards, onNavigateToMindMaps, onNavigateToStoryBoxes } = props;
  return {
    forYou: { label: 'For you', icon: <User className="w-3.5 h-3.5 text-lira-nav-accent" />, tab: 'ForYou', action: () => onNavigateToForYou?.() },
    projects: { label: 'Projects', icon: <FolderKanban className="w-3.5 h-3.5 text-lira-nav-accent" />, tab: 'Projects', action: () => onNavigateToProjects?.() },
    sprints: { label: 'Sprints', icon: <CalendarClock className="w-3.5 h-3.5 text-lira-nav-accent" />, tab: 'SprintsHub', action: () => onNavigateToSprints?.() },
    allTickets: { label: 'All tickets', icon: <Ticket className="w-3.5 h-3.5 text-lira-nav-accent" />, tab: 'AllTickets', action: () => onNavigateToAllTickets?.() },
    roadmaps: { label: 'Roadmaps', icon: <MapIcon className="w-3.5 h-3.5 text-lira-nav-accent" />, tab: 'Roadmaps', action: () => onNavigateToRoadmaps?.() },
    dashboards: { label: 'Dashboards', icon: <LayoutDashboard className="w-3.5 h-3.5 text-lira-nav-accent" />, tab: 'Dashboards', action: () => onNavigateToDashboards?.() },
    mindMaps: { label: 'Storyboards', icon: <Network className="w-3.5 h-3.5 text-lira-nav-accent" />, tab: 'MindMaps', action: () => onNavigateToMindMaps?.() },
    storyBoxes: { label: 'Story boxes', icon: <Layers className="w-3.5 h-3.5 text-lira-nav-accent" />, tab: 'StoryBoxes', action: () => onNavigateToStoryBoxes?.() },
  };
}
