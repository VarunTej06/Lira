import type { Issue } from '../types/issue';

/** The board's tickets as a CSV file's text: one quoted row per ticket under a header row. */
export function issuesToCSV(issues: Issue[]): string {
  const header = ['Key', 'Title', 'Type', 'Status', 'Priority', 'Assignee', 'Labels', 'Due Date'];
  const quote = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows = issues.map(i => [
    quote(i.key),
    quote(i.title),
    quote(i.type),
    quote(i.status),
    quote(i.priority),
    quote(i.assignee ?? ''),
    quote((i.labels ?? []).join('; ')),
    quote(i.dueDate ? new Date(i.dueDate).toLocaleDateString() : ''),
  ].join(','));
  return [header.join(','), ...rows].join('\n');
}
