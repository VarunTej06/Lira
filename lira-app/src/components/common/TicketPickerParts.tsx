import type React from 'react';
import { X } from 'lucide-react';
import type { Issue } from '../../types/issue';
import { TypeIcon } from './Icons';
import { statusLabel } from '../../utils/status';

const Tick = () => <svg aria-hidden="true" viewBox="0 0 12 12" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 6.5l2.2 2.2L9.5 3.5" /></svg>;

interface PickerHeaderProps {
  title: string;
  hint: string;
  icon: React.ReactNode;
  iconClass: string;
  onClose: () => void;
}

/** The title, the hint under it and the close button. */
export function PickerHeader({ title, hint, icon, iconClass, onClose }: PickerHeaderProps) {
  return (
    <div className="flex items-start justify-between px-5 py-4 border-b border-lira-border">
      <div className="flex items-start gap-3">
        <span className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${iconClass}`}>{icon}</span>
        <div>
          <h2 className="text-base font-bold text-lira-text">{title}</h2>
          <p className="text-xs text-lira-muted mt-0.5">{hint}</p>
        </div>
      </div>
      <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-gray-100 text-lira-muted cursor-pointer"><X className="w-4 h-4" /></button>
    </div>
  );
}

interface PickerRowProps {
  issue: Issue;
  on: boolean;
  testId: string;
  /** How the ticket relates to the caller; chosen only when the picker was given relations. */
  relation: string;
  relations?: readonly { value: string; label: string }[];
  onToggle: () => void;
  onRelationChange: (value: string) => void;
}

/** One ticket in the list: a tick box, its type, key, title and status, and (when ticked) a dropdown for how it relates. */
export function PickerRow({ issue: i, on, testId, relation, relations, onToggle, onRelationChange }: PickerRowProps) {
  return (
    <li className={`flex items-center gap-2 rounded-lg transition-colors ${on ? 'bg-lira-blue-light ring-1 ring-lira-blue' : 'hover:bg-gray-50'}`}>
      <label data-testid={`${testId}-${i.key}`} className="flex-1 min-w-0 flex items-center gap-2.5 px-2.5 py-2 cursor-pointer">
        <input type="checkbox" className="sr-only peer" checked={on} onChange={onToggle} />
        <span className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 peer-focus-visible:ring-2 peer-focus-visible:ring-lira-blue ${on ? 'bg-lira-blue border-lira-blue text-lira-on-blue' : 'border-gray-300 bg-white'}`}>{on && <Tick />}</span>
        <TypeIcon type={i.type} className="w-4 h-4 flex-shrink-0" />
        <span className="font-mono text-xs font-semibold text-lira-muted w-20 flex-shrink-0">{i.key}</span>
        <span className="flex-1 min-w-0 text-sm text-lira-text truncate">{i.title}</span>
        <span className="text-3xs text-lira-muted flex-shrink-0">{statusLabel(i.status)}</span>
      </label>
      {on && relations && (
        <select value={relation} onChange={e => onRelationChange(e.target.value)} aria-label={`How ${i.key} is linked`} data-testid={`${testId}-relation-${i.key}`}
          className="mr-2 text-xs border border-lira-border rounded-md px-1.5 py-1 bg-white text-lira-text cursor-pointer flex-shrink-0">
          {relations.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      )}
    </li>
  );
}

interface PickerFooterProps {
  picked: Issue[];
  confirmLabel: string;
  confirmClass: string;
  testId: string;
  onClose: () => void;
  onConfirm: () => void;
}

/** The count of chosen tickets, Cancel, and the confirm button. */
export function PickerFooter({ picked, confirmLabel, confirmClass, testId, onClose, onConfirm }: PickerFooterProps) {
  return (
    <div className="flex items-center justify-between gap-2 px-5 py-3 border-t border-lira-border bg-gray-50/60">
      <span className="text-xs text-lira-muted truncate">{picked.length === 0 ? 'Select one or more tickets' : `${picked.length} selected: ${picked.map(c => c.key).join(', ')}`}</span>
      <div className="flex gap-2 flex-shrink-0">
        <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-lira-muted hover:text-lira-text rounded-lg cursor-pointer">Cancel</button>
        <button type="button" disabled={picked.length === 0} data-testid={`${testId}-confirm`} onClick={onConfirm}
          className={`px-4 py-2 text-sm font-semibold rounded-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${confirmClass}`}>
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
