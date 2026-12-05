import { useMemo } from 'react';
import { currentTime } from '../utils/clock';
import { addTemplate, readTemplates, removeTemplate, TICKET_TEMPLATES_KEY, type TemplateFields, type TicketTemplate } from '../utils/ticketTemplates';
import { useStoredList } from './useStoredList';

/** The organisation's ticket templates, live wherever they are shown, with saving (an error message when refused) and deleting. */
export function useTicketTemplates() {
  const [stored, save] = useStoredList<TicketTemplate>(TICKET_TEMPLATES_KEY);
  const templates = useMemo(() => readTemplates(stored), [stored]);
  const add = (name: string, fields: TemplateFields): string | undefined => {
    const r = addTemplate(templates, name, fields, crypto.randomUUID(), currentTime().toISOString());
    if (!r.error) save(r.list);
    return r.error;
  };
  const remove = (id: string) => save(removeTemplate(templates, id));
  return { templates, add, remove };
}
