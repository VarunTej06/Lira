import { useState } from 'react';
import { useFocusOnMount } from '../../../hooks/useFocusOnMount';

// Reusable detail row
export const DetailRow: React.FC<{ icon: React.ReactNode; label: string; children: React.ReactNode }> = ({ icon, label, children }) => (
  <div className="flex items-start gap-2 py-2 border-b border-gray-100 last:border-0">
    <div className="flex items-center gap-1.5 w-24 flex-shrink-0 text-xs text-lira-muted mt-1.5">
      <span>{icon}</span>
      <span className="truncate">{label}</span>
    </div>
    <div className="flex-1 min-w-0 mt-0.5">{children}</div>
  </div>
);

/** Adds labels one after another: Enter or a comma adds what was typed and the box stays open; Escape or clicking away closes it. */
export const LabelAdder: React.FC<{ onAdd: (l: string) => void }> = ({ onAdd }) => {
  const focusRef = useFocusOnMount<HTMLInputElement>();
  const [adding, setAdding] = useState(false);
  const [val, setVal] = useState('');
  const commit = () => { if (val.trim()) onAdd(val); setVal(''); };
  if (adding) {
    return (
      <input
        ref={focusRef} value={val} onChange={e => setVal(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit(); }
          if (e.key === 'Escape') { e.stopPropagation(); setVal(''); setAdding(false); }
        }}
        onBlur={() => { commit(); setAdding(false); }}
        aria-label="Add a label"
        className="text-xs border border-lira-blue rounded-full px-2 py-0.5 outline-none w-20"
        placeholder="label"
      />
    );
  }
  return (
    <button type="button" onClick={() => setAdding(true)} className="px-1.5 py-0.5 text-xs text-lira-muted hover:text-lira-blue border border-dashed border-lira-border hover:border-lira-blue rounded-full transition-colors">
      + Add
    </button>
  );
};
