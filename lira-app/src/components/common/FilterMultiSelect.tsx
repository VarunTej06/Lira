
import type React from 'react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';
import { AnimatePresence, motion, menuPop } from './motionPresets';
import { useResetWhen } from '../../hooks/useResetWhen';
import { placePanel } from './filterPlacement';
import { narrowOptions, panelStyle, type PanelPosition } from './filterOptions';
import { useDismiss } from '../../hooks/useDismiss';
import { useFocusOnMount } from '../../hooks/useFocusOnMount';

interface FilterOption { value: string; label: string; color?: string }

interface Props {
  label: string;
  icon?: React.ReactNode;
  options: FilterOption[];
  selected: string[];
  onToggle: (value: string) => void;
  onClear?: () => void;
  /** Adds a text box that narrows the list (used for labels). */
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  /** One value at a time (radio buttons). Choosing closes the list. */
  single?: boolean;
  /** Highlight the button (a filter is set). Default: something is selected. */
  active?: boolean;
  /** Shown on the button after the label, for a single choice ("Sprint: Current"). */
  valueLabel?: string;
}

/** The text box that narrows the list. */
function SearchBox({ query, onChange, placeholder }: { query: string; onChange: (q: string) => void; placeholder: string }) {
  const focusRef = useFocusOnMount<HTMLInputElement>();
  return (
          <div className="p-2 border-b border-lira-border">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-lira-muted" />
              <input
                ref={focusRef}
                value={query}
                onChange={e => onChange(e.target.value)}
                placeholder={placeholder}
                aria-label={placeholder}
                className="w-full text-sm border border-lira-border rounded-lg pl-8 pr-2 py-1.5 focus:outline-none focus:border-lira-blue focus:ring-1 focus:ring-lira-blue bg-white"
              />
            </div>
          </div>
  );
}

/** One value: a checkbox (or radio button), its colour dot and its name. */
function OptionRow({ option, on, single, group, onPick }: { option: FilterOption; on: boolean; single: boolean; group: string; onPick: () => void }) {
  return (
      <li>
        <label className="flex items-center gap-2.5 px-3 py-1.5 text-sm cursor-pointer hover:bg-gray-50">
          <input type={single ? 'radio' : 'checkbox'} name={single ? group : undefined} className="sr-only peer" checked={on} onChange={onPick} />
          <span className={`w-4 h-4 ${single ? 'rounded-full' : 'rounded'} border flex items-center justify-center flex-shrink-0 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-lira-blue ${on ? 'bg-lira-blue border-lira-blue text-lira-on-blue' : 'border-gray-300 bg-white'}`}>
            {on && <Check className="w-3 h-3" strokeWidth={3} />}
          </span>
          {option.color && <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: option.color }} />}
          <span className="truncate">{option.label}</span>
        </label>
      </li>
  );
}

/** The button that opens the list: its label, how many values are chosen (or the chosen one), and an arrow. */
function FilterButton({ buttonRef, label, icon, open, highlighted, count, valueLabel, onClick }: {
  buttonRef: React.RefObject<HTMLButtonElement>; label: string; icon?: React.ReactNode; open: boolean; highlighted: boolean;
  /** How many values are chosen; 0 hides the number (single choice shows its value instead). */
  count: number; valueLabel?: string; onClick: () => void;
}) {
  return (
  <button
    ref={buttonRef}
    type="button"
    onClick={onClick}
    aria-haspopup="dialog"
    aria-expanded={open}
    data-testid={`filter-${label.toLowerCase()}`}
    className={`flex items-center gap-1.5 px-3 py-1.5 text-sm border rounded transition-colors cursor-pointer ${
      highlighted ? 'border-lira-blue text-lira-blue bg-lira-blue-light hover:brightness-95' : 'text-lira-muted border-lira-border hover:bg-gray-50'
    }`}
  >
    {icon}
    <span>{label}{valueLabel ? <span className="font-semibold">{`: ${valueLabel}`}</span> : null}</span>
    {count > 0 && <span className="bg-lira-blue-light text-lira-blue text-xs rounded-full px-1.5 font-semibold">{count}</span>}
    <ChevronDown className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} />
  </button>
  );
}

/**
 * A small filter dropdown with a checkbox for every value, so one or several can be chosen.
 * The list scrolls inside the dropdown and is drawn above everything else, so it is never clipped.
 */
export const FilterMultiSelect: React.FC<Props> = ({ label, icon, options, selected, onToggle, onClear, searchable, searchPlaceholder = 'Search', emptyText = 'Nothing to choose', single, valueLabel, active }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<PanelPosition | null>(null);

  useResetWhen([open], () => { if (!open) setQuery(''); });

  useLayoutEffect(() => {
    if (!open || !trigger.current) return;
    const a = trigger.current.getBoundingClientRect();
    setPos(placePanel(a, panel.current?.offsetWidth ?? 240, panel.current?.scrollHeight ?? 320, { width: window.innerWidth, height: window.innerHeight }));
  }, [open, query, options.length]);

  useDismiss(open, setOpen, panel, trigger);

  const shown = useMemo(() => narrowOptions(options, query), [options, query]);

  const count = selected.length;

  return (
    <div className="relative">
      <FilterButton
        buttonRef={trigger}
        label={label}
        icon={icon}
        open={open}
        highlighted={active ?? count > 0}
        count={single ? 0 : count}
        valueLabel={single ? valueLabel : undefined}
        onClick={() => setOpen(o => !o)}
      />

      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              ref={panel}
              {...menuPop}
              role="dialog"
              aria-label={`${label} filter`}
              style={panelStyle(pos)}
              className="w-60 bg-white border border-lira-border rounded-xl flex flex-col text-lira-text"
            >
              {searchable && <SearchBox query={query} onChange={setQuery} placeholder={searchPlaceholder} />}
              <ul className="overflow-y-auto overscroll-contain py-1 flex-1 min-h-0" aria-label={label}>
                {shown.length === 0 && <li className="px-3 py-3 text-xs text-lira-muted text-center">{options.length === 0 ? emptyText : 'No match'}</li>}
                {shown.map(o => (
                  <OptionRow key={o.value} option={o} on={selected.includes(o.value)} single={!!single} group={`filter-${label}`} onPick={() => { onToggle(o.value); if (single) setOpen(false); }} />
                ))}
              </ul>
              {count > 0 && onClear && (
                <div className="border-t border-lira-border px-3 py-2">
                  <button type="button" onClick={onClear} className="text-xs font-medium text-lira-muted hover:text-red-500 cursor-pointer">Clear {label.toLowerCase()}</button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
};
