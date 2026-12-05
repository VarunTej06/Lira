import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useTicketTemplates } from '../../hooks/useTicketTemplates';
import { fillFromTemplate, type TemplateFields } from '../../utils/ticketTemplates';
import type { IssueType, Priority } from '../../types/issue';
import { alertDialog, confirmDialog, promptDialog } from '../common/dialogStore';
import { reportError } from '../../utils/reportError';

/** The Create dialog's fields and their setters, so a template can be read from and written into the form. */
export interface TemplateForm extends TemplateFields {
  setType: (v: IssueType) => void; setTitle: (v: string) => void; setDescription: (v: string) => void; setLabels: (v: string) => void; setPriority: (v: Priority) => void;
}

const BUTTON = 'rounded px-2.5 py-1 border border-lira-border text-lira-text disabled:opacity-50';

/** "From template" for the Create dialog: pick a template to fill the form, delete one, or save what is filled in as a new one. */
export function TicketTemplatePicker({ form }: { form: TemplateForm }) {
  const { templates, add, remove } = useTicketTemplates();
  const [chosenId, setChosenId] = useState('');
  const chosen = templates.find(t => t.id === chosenId);

  function fill() {
    if (!chosen) return;
    const f = fillFromTemplate(chosen, form.title);
    form.setType(f.type); form.setTitle(f.title); form.setDescription(f.description); form.setLabels(f.labels); form.setPriority(f.priority);
  }
  async function saveAsTemplate() {
    const name = await promptDialog({ title: 'Save as a template', label: 'Template name', placeholder: 'Bug report', confirmLabel: 'Save' });
    if (name === null) return;
    const error = add(name, form);
    if (error) await alertDialog({ title: 'The template was not saved', message: error });
  }
  async function deleteChosen() {
    if (!chosen) return;
    if (!(await confirmDialog({ title: `Delete "${chosen.name}"?`, message: 'The template is deleted for everyone. Tickets made from it are not touched.', confirmLabel: 'Delete', tone: 'danger' }))) return;
    remove(chosen.id);
    setChosenId('');
  }

  return (
    <fieldset className="flex flex-wrap items-center gap-2 text-ui">
      <legend className="sr-only">Ticket templates</legend>
      <label htmlFor="ticket-template" className="font-semibold text-lira-text">From template</label>
      <select id="ticket-template" value={chosenId} onChange={e => setChosenId(e.target.value)} disabled={templates.length === 0}
        className="border border-lira-border rounded px-2 py-1 bg-lira-surface text-lira-text disabled:opacity-50">
        <option value="">{templates.length === 0 ? 'No templates yet' : 'Choose a template'}</option>
        {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <button type="button" onClick={fill} disabled={!chosen} className={BUTTON}>Fill in</button>
      <button type="button" onClick={() => { deleteChosen().catch(reportError('Deleting a ticket template')); }} disabled={!chosen} aria-label="Delete the chosen template" title="Delete the chosen template"
        className="p-1.5 rounded text-lira-muted disabled:opacity-50"><Trash2 aria-hidden className="w-3.5 h-3.5" /></button>
      <button type="button" onClick={() => { saveAsTemplate().catch(reportError('Saving a ticket template')); }} className={`${BUTTON} ml-auto`}>Save as template</button>
    </fieldset>
  );
}
