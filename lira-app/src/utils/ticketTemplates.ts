import { z } from 'zod';
import type { IssueType, Priority } from '../types/issue';

/** Where the templates are kept: shared by the organisation (board-config in the data files, the shared store in the hosted edition). */
export const TICKET_TEMPLATES_KEY = 'lira_ticket_templates';
export const MAX_TEMPLATES = 50;
const MAX_NAME = 60;
const NO_CONTROL = /^[^\p{Cc}]*$/u;

const TemplateSchema = z.strictObject({
  id: z.string().min(1).max(64).regex(NO_CONTROL),
  name: z.string().min(1).max(MAX_NAME).regex(NO_CONTROL),
  type: z.enum(['task', 'bug', 'epic', 'subtask']),
  titlePrefix: z.string().max(200).regex(NO_CONTROL),
  description: z.string().max(20000),
  labels: z.string().max(500).regex(NO_CONTROL),
  priority: z.enum(['highest', 'high', 'medium', 'low', 'lowest']),
  createdAt: z.string().max(40),
});
export type TicketTemplate = z.infer<typeof TemplateSchema>;

/** The fields of the Create dialog a template fills. */
export interface TemplateFields { type: IssueType; title: string; description: string; labels: string; priority: Priority }

/** The stored templates that pass the schema; anything else (hand-edited, from an older version, hostile) is left out. */
export const readTemplates = (raw: readonly unknown[]): TicketTemplate[] =>
  raw.flatMap(x => { const r = TemplateSchema.safeParse(x); return r.success ? [r.data] : []; });

const isBlank = (html: string) => html.replace(/<[^>]*>/g, '').trim() === '';

/** Saves the form's fields as a named template. Refused for a blank, long or repeated name, an empty form, or too many templates. */
export function addTemplate(list: readonly TicketTemplate[], name: string, f: TemplateFields, id: string, now: string): { list: TicketTemplate[]; error?: string } {
  const clean = name.trim();
  const refuse = (error: string) => ({ list: [...list], error });
  if (!clean) return refuse('Give it a name.');
  if (clean.length > MAX_NAME) return refuse(`Use at most ${MAX_NAME} characters.`);
  if (list.some(t => t.name.toLowerCase() === clean.toLowerCase())) return refuse('A template with this name exists.');
  if (!f.title.trim() && isBlank(f.description) && !f.labels.trim()) return refuse('Fill in a title, description or labels first.');
  if (list.length >= MAX_TEMPLATES) return refuse(`You can keep ${MAX_TEMPLATES} templates. Delete one first.`);
  const made = TemplateSchema.safeParse({ id, name: clean, type: f.type, titlePrefix: f.title, description: f.description, labels: f.labels, priority: f.priority, createdAt: now });
  return made.success ? { list: [...list, made.data] } : refuse('These fields are too long for a template.');
}

export const removeTemplate = (list: readonly TicketTemplate[], id: string): TicketTemplate[] => list.filter(t => t.id !== id);

/** The form's fields from a template: its prefix goes before what is already typed (once), the rest replaces what is there. */
export const fillFromTemplate = (t: TicketTemplate, typedTitle: string): TemplateFields => ({
  type: t.type, title: typedTitle.startsWith(t.titlePrefix) ? typedTitle : `${t.titlePrefix}${typedTitle}`, description: t.description, labels: t.labels, priority: t.priority,
});
