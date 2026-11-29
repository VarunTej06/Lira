import type { Ref } from 'react';
import { SpaceIcon, SpaceIconPicker } from '../common/SpaceIcon';

interface FieldsProps {
  name: string;
  spaceKey: string;
  icon: string;
  description: string;
  nameRef: Ref<HTMLInputElement>;
  onNameChange: (name: string) => void;
  setKey: (key: string) => void;
  setIcon: (icon: string) => void;
  setDescription: (description: string) => void;
}

export function CreateSpaceFields({ name, spaceKey: key, icon, description, nameRef: focusRef, onNameChange, setKey, setIcon, setDescription }: FieldsProps) {
  return (
    <>
        <div>
          <span className="block text-xs font-semibold text-lira-muted mb-2 uppercase tracking-wide">Icon</span>
          <SpaceIconPicker value={icon} onChange={setIcon} />
        </div>

        <div>
          <label htmlFor="create-space-modal-name" className="block text-xs font-semibold text-lira-muted mb-1.5 uppercase tracking-wide">
            Name <span className="text-red-500">*</span>
          </label>
          <input id="create-space-modal-name"
            ref={focusRef}
            value={name}
            onChange={e => onNameChange(e.target.value)}
            placeholder="e.g. Python Mastery"
            className="w-full text-sm border border-lira-border rounded-lg px-3 py-2.5 focus:outline-none focus:border-lira-blue focus:ring-1 focus:ring-lira-blue transition-all"
          />
        </div>

        <div>
          <label htmlFor="create-space-modal-key" className="block text-xs font-semibold text-lira-muted mb-1.5 uppercase tracking-wide">
            Key <span className="text-red-500">*</span>
          </label>
          <input id="create-space-modal-key"
            value={key}
            onChange={e => setKey(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6))}
            placeholder="e.g. PY"
            className="w-full text-sm border border-lira-border rounded-lg px-3 py-2.5 focus:outline-none focus:border-lira-blue focus:ring-1 focus:ring-lira-blue font-mono uppercase transition-all"
          />
          <p className="text-3xs text-lira-muted mt-1">Used as ticket prefix (e.g. {key || 'KEY'}-1)</p>
        </div>

        <div>
          <label htmlFor="create-space-modal-description" className="block text-xs font-semibold text-lira-muted mb-1.5 uppercase tracking-wide">Description</label>
          <textarea id="create-space-modal-description"
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Optional description..."
            rows={2}
            className="w-full text-sm border border-lira-border rounded-lg px-3 py-2.5 focus:outline-none focus:border-lira-blue resize-none transition-all"
          />
        </div>
    </>
  );
}

/** How the space will look in lists: its icon, name and the first ticket keys. */
export function SpacePreview({ icon, name, spaceKey: key }: { icon: string; name: string; spaceKey: string }) {
  return (
    <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-lira-border">
      <div className="w-10 h-10 rounded-lg flex items-center justify-center text-xl bg-lira-blue-light text-lira-blue">
        <SpaceIcon icon={icon} className="w-5 h-5" />
      </div>
      <div>
        <p className="text-sm font-semibold text-lira-text">{name || 'Space Name'}</p>
        <p className="text-xs text-lira-muted font-mono">{key || 'KEY'}-1, {key || 'KEY'}-2...</p>
      </div>
    </div>
  );
}
