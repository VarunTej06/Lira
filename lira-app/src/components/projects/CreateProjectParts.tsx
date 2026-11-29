import type { ReactNode } from 'react';
import { Layers, PlusCircle } from 'lucide-react';
import { SpaceIconPicker } from '../common/SpaceIcon';
import type { Space } from '../../types/space';

const LABEL = 'block text-xs font-semibold text-lira-muted uppercase tracking-wider mb-1.5';
const INPUT = 'w-full text-sm border border-lira-border rounded-lg px-3.5 py-2.5 focus:outline-none focus:border-lira-blue focus:ring-1 focus:ring-lira-blue transition-all';

const Field = ({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) => (
  <div>
    <span className={LABEL}>{label}{required && <> <span className="text-red-500">*</span></>}</span>
    {children}
  </div>
);

/** A selectable card for the two ways of choosing a space. */
function ChoiceCard({ selected, onSelect, icon, title, text }: { selected: boolean; onSelect: () => void; icon: ReactNode; title: string; text: string }) {
  return (
    <label className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all ${selected ? 'border-lira-blue bg-lira-blue-light/40' : 'border-gray-200 hover:border-gray-300 bg-white'}`}>
      <div className="flex items-center gap-2.5">
        <input type="radio" name="spaceAssociation" checked={selected} onChange={onSelect} className="w-4 h-4 text-lira-blue focus:ring-lira-blue cursor-pointer" />
        {icon}
        <span className="text-sm font-semibold text-lira-text">{title}</span>
      </div>
      <p className="text-xs text-lira-muted mt-1.5 pl-6">{text}</p>
    </label>
  );
}

export interface ProjectFieldsProps {
  name: string; onName: (v: string) => void;
  projectKey: string; onKey: (v: string) => void;
  lead: string; onLead: (v: string) => void;
  description: string; onDescription: (v: string) => void;
  focusRef: (el: HTMLInputElement | null) => void;
}

export function ProjectFields({ name, onName, projectKey: key, onKey, lead, onLead, description, onDescription, focusRef }: ProjectFieldsProps) {
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="sm:col-span-2">
          <Field label="Project Name" required>
            <input type="text" required ref={focusRef} value={name} onChange={e => onName(e.target.value)} placeholder="e.g. MLOps Automated Pipeline" className={INPUT} />
          </Field>
        </div>
        <Field label="Key / Prefix" required>
          <input type="text" required value={key} onChange={e => onKey(e.target.value)} placeholder="e.g. MLOP" maxLength={6} className={`${INPUT} font-mono uppercase`} />
          <p className="text-3xs text-lira-muted mt-1 font-mono">Issues: {key || 'KEY'}-1</p>
        </Field>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Project owner" required>
          <input type="text" required value={lead} onChange={e => onLead(e.target.value)} placeholder="The owner's name" className={INPUT} />
        </Field>
        <Field label="Project Category">
          <div className="flex items-center gap-2 h-[42px] px-3.5 bg-gray-50 border border-lira-border rounded-lg text-sm text-lira-text">
            <span className="w-2 h-2 rounded-full bg-emerald-500" /><span>Software Engineering</span>
          </div>
        </Field>
      </div>

      <Field label="Description">
        <textarea value={description} onChange={e => onDescription(e.target.value)} rows={2} placeholder="High-level mission, engineering deliverables, repository goals, and architectural scope..." className="w-full text-sm border border-lira-border rounded-lg px-3.5 py-2.5 focus:outline-none focus:border-lira-blue resize-none transition-all" />
      </Field>
    </>
  );
}

export interface SpaceAssociationProps {
  spaces: Space[];
  associationType: 'existing' | 'new'; onAssociationType: (t: 'existing' | 'new') => void;
  selectedSpaceId: number; onSelectedSpaceId: (id: number) => void;
  newSpaceIcon: string; onNewSpaceIcon: (icon: string) => void;
  projectKey: string;
}

export function SpaceAssociation({ spaces, associationType, onAssociationType, selectedSpaceId, onSelectedSpaceId, newSpaceIcon, onNewSpaceIcon, projectKey: key }: SpaceAssociationProps) {
  return (
    <div className="space-y-3 pt-2 border-t border-lira-border">
      <span className="block text-xs font-semibold text-lira-muted uppercase tracking-wider">Space Association <span className="text-red-500">*</span></span>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <ChoiceCard selected={associationType === 'existing'} onSelect={() => onAssociationType('existing')} icon={<Layers className="w-4 h-4 text-lira-blue" />} title="Link to existing Space" text="Bind this project to an already established Space and its Kanban board issues." />
        <ChoiceCard selected={associationType === 'new'} onSelect={() => onAssociationType('new')} icon={<PlusCircle className="w-4 h-4 text-emerald-600" />} title="Create new Space" text="Provision a brand new isolated workspace partition and disk shard." />
      </div>

      {associationType === 'existing' ? (
        <div className="p-3 bg-gray-50 border border-lira-border rounded-xl space-y-2 animate-fade-in">
          <label htmlFor="create-project-modal-select-space-to-link" className="block text-xs font-medium text-lira-text">Select Space to Link:</label>
          <select id="create-project-modal-select-space-to-link" value={selectedSpaceId} onChange={e => onSelectedSpaceId(Number(e.target.value))} className="w-full text-sm border border-lira-border rounded-lg px-3 py-2 bg-white text-lira-text focus:outline-none focus:border-lira-blue cursor-pointer">
            {spaces.map(sp => <option key={sp.id} value={sp.id}>{sp.name} ({sp.key})</option>)}
          </select>
        </div>
      ) : (
        <div className="p-3.5 bg-gray-50 border border-lira-border rounded-xl space-y-3 animate-fade-in">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-lira-text uppercase tracking-wider">New Space Customization</span>
            <span className="text-2xs text-lira-muted font-mono">{key || 'KEY'}.json on disk</span>
          </div>
          <div>
            <span className="block text-xs text-lira-muted mb-1.5">Space Icon</span>
            <SpaceIconPicker value={newSpaceIcon} onChange={onNewSpaceIcon} />
          </div>
        </div>
      )}
    </div>
  );
}
