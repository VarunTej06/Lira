import type { Issue, IssueType } from '../../types/issue';
import type { Project } from '../../types/project';
import type { Space } from '../../types/space';
import { actionCommands, createCommands, pageCommands, projectCommands, spaceCommands, sprintCommands, ticketCommands, type Command } from '../../utils/commandPalette';
import { isHosted } from '../../utils/edition';
import { CommandPalette } from './CommandPalette';

export interface PaletteData { spaces: Space[]; projects: Project[]; sprintKeys: string[]; issues: Issue[] }
export interface PaletteActions { go: (path: string) => void; openIssue: (issue: Issue) => void; createTicket: () => void; createIn: (type: IssueType, spaceId: number) => void; createSpace: () => void }

/** The palette with what this app has to offer: its pages, spaces, projects, sprints, the tickets that match the search, and the actions. */
export function AppCommandPalette({ data, actions, onClose }: { data: PaletteData; actions: PaletteActions; onClose: () => void }) {
  const { go } = actions;
  const commands = (query: string): Command[] => [
    ...pageCommands(go, isHosted()), ...spaceCommands(data.spaces, go), ...projectCommands(data.projects, go), ...sprintCommands(data.sprintKeys, go),
    ...ticketCommands(data.issues, query, actions.openIssue), ...createCommands(query, data.spaces, actions.createIn), ...actionCommands(actions),
  ];
  return <CommandPalette commands={commands} onClose={onClose} />;
}
