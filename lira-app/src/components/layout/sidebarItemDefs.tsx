import type React from 'react';
import {
  User, Map as MapIcon, Folder, Ticket, CalendarClock, LayoutDashboard, EyeOff as HiddenIcon, FolderKanban, Network, Layers,
} from 'lucide-react';

export interface SidebarItemDef {
  key: string;
  label: string;
  icon: React.ReactNode;
  locked?: boolean;
}

const ico = 'w-4 h-4 text-gray-500';
export const NAV_ITEMS: Record<string, SidebarItemDef> = {
  forYou: { key: 'forYou', label: 'For you', icon: <User className={ico} />, locked: true },
  projects: { key: 'projects', label: 'Projects', icon: <FolderKanban className="w-4 h-4 text-lira-blue" /> },
  sprints: { key: 'sprints', label: 'Sprints', icon: <CalendarClock className="w-4 h-4 text-teal-500" /> },
  allTickets: { key: 'allTickets', label: 'All tickets', icon: <Ticket className="w-4 h-4 text-yellow-500" /> },
  roadmaps: { key: 'roadmaps', label: 'Roadmaps', icon: <MapIcon className="w-4 h-4 text-orange-500" /> },
  dashboards: { key: 'dashboards', label: 'Dashboards', icon: <LayoutDashboard className="w-4 h-4 text-lira-blue" /> },
  mindMaps: { key: 'mindMaps', label: 'Storyboards', icon: <Network className="w-4 h-4 text-lira-blue" /> },
  storyBoxes: { key: 'storyBoxes', label: 'Story boxes', icon: <Layers className="w-4 h-4 text-lira-blue" /> },
};

export const SECTION_ITEMS: Record<string, SidebarItemDef> = {
  sec_spaces: { key: 'sec_spaces', label: 'Spaces', icon: <Folder className={ico} /> },
  sec_projects: { key: 'sec_projects', label: 'Projects', icon: <FolderKanban className={ico} /> },
  sec_sprints: { key: 'sec_sprints', label: 'Sprints', icon: <CalendarClock className={ico} /> },
  sec_hidden: { key: 'sec_hidden', label: 'Hidden spaces', icon: <HiddenIcon className="w-4 h-4 text-amber-500" /> },
};
