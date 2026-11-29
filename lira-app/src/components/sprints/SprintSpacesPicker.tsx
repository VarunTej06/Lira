import type React from 'react';
import type { Space } from '../../types/space';
import { must } from '../../utils/must';

interface SprintSpacesPickerProps {
  spaces: Space[];
  /** Selected space ids. An empty list means every space. */
  value: number[];
  onChange: (ids: number[]) => void;
}

/** Which spaces work in a sprint. "All spaces" is the default; untick it to choose a few. */
export const SprintSpacesPicker: React.FC<SprintSpacesPickerProps> = ({ spaces, value, onChange }) => {
  const all = value.length === 0;
  const toggle = (id: number) => onChange(value.includes(id) ? value.filter(v => v !== id) : [...value, id]);
  return (
    <fieldset className="space-y-2">
      <legend className="block text-xs font-semibold text-lira-muted mb-1 uppercase tracking-wide">Spaces in this sprint</legend>
      <label className="flex items-center gap-2 text-sm text-lira-text cursor-pointer">
        <input type="checkbox" checked={all} onChange={() => onChange(all ? spaces.slice(0, 1).map(s => must(s.id)) : [])} />
        All spaces
      </label>
      {!all && (
        <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-1">
          {spaces.map(s => (
            <label key={s.id} className={`flex items-center gap-2 text-sm rounded-lg border px-2.5 py-1.5 cursor-pointer ${value.includes(must(s.id)) ? 'border-lira-blue bg-lira-blue-light text-lira-blue' : 'border-lira-border bg-white text-lira-text'}`}>
              <input type="checkbox" checked={value.includes(must(s.id))} onChange={() => toggle(must(s.id))} />
              <span className="truncate">{s.name}</span>
            </label>
          ))}
        </div>
      )}
      <p className="text-2xs text-lira-muted">
        {all ? 'Every space can add tickets to this sprint.' : value.length === 0 ? '' : `${value.length} of ${spaces.length} spaces. The others stay out until you add them.`}
      </p>
    </fieldset>
  );
};
