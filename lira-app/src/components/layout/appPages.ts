import { lazyNamed } from '../../utils/lazyNamed';

// Every page except the board is fetched when it is first opened, so the first load stays small
export const MindMapsPage = lazyNamed(() => import('../mindmap/MindMapsPage'), 'MindMapsPage');
export const MindMapEditor = lazyNamed(() => import('../mindmap/MindMapEditor'), 'MindMapEditor');
export const StoryBoxesPage = lazyNamed(() => import('../storybox/StoryBoxesPage'), 'StoryBoxesPage');
export const SettingsRoutes = lazyNamed(() => import('../settings/SettingsRoutes'), 'SettingsRoutes');
export const DashboardsPage = lazyNamed(() => import('../dashboards/DashboardsPage'), 'DashboardsPage');
export const FiltersPage = lazyNamed(() => import('../filter/FiltersPage'), 'FiltersPage');
export const ProjectsOverview = lazyNamed(() => import('../projects/ProjectsOverview'), 'ProjectsOverview');
export const ProjectDetailView = lazyNamed(() => import('../projects/ProjectDetailView'), 'ProjectDetailView');
export const SprintsPage = lazyNamed(() => import('../sprints/SprintsPage'), 'SprintsPage');
export const SprintsOverview = lazyNamed(() => import('../sprints/SprintsOverview'), 'SprintsOverview');
export const ForYouPage = lazyNamed(() => import('../foryou/ForYouPage'), 'ForYouPage');
export const AllTicketsPage = lazyNamed(() => import('../sprints/AllTicketsPage'), 'AllTicketsPage');
export const RoadmapsRoute = lazyNamed(() => import('../roadmap/RoadmapsRoute'), 'RoadmapsRoute');

// Once the first screen is showing, the other pages are fetched quietly, so opening them one after another does not wait on the network
export const PAGE_LOADERS = [
  () => import('../dashboards/DashboardsPage'), () => import('../filter/FiltersPage'),
  () => import('../projects/ProjectsOverview'), () => import('../projects/ProjectDetailView'),
  () => import('../sprints/SprintsPage'), () => import('../sprints/SprintsOverview'),
  () => import('../foryou/ForYouPage'), () => import('../sprints/AllTicketsPage'),
  () => import('../roadmap/RoadmapsRoute'),
];
