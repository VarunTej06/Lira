import { ListFilter } from 'lucide-react';
import { useStoredList } from '../../../hooks/useStoredList';
import { pinnedFilters, SAVED_FILTERS_KEY, type SavedFilter } from '../../../utils/savedFilters';

/** The saved filters pinned on the Filters page; each opens that page with the filter applied. Hidden when none is pinned. */
export function PinnedFiltersSection({ onOpenSavedFilter }: { onOpenSavedFilter?: (id: string) => void }) {
  const [list] = useStoredList<SavedFilter>(SAVED_FILTERS_KEY);
  const pinned = pinnedFilters(list);
  if (pinned.length === 0 || !onOpenSavedFilter) return null;
  return (
    <section aria-label="Pinned filters" className="py-2 border-b border-white/10">
      <h2 className="px-3 mb-1 text-white/60 text-3xs font-semibold uppercase tracking-wider">Pinned filters</h2>
      <ul className="px-2 space-y-0.5">
        {pinned.map(f => (
          <li key={f.id}>
            <button type="button" onClick={() => onOpenSavedFilter(f.id)} title={f.name}
              className="w-full flex items-center gap-3 px-3 min-h-8 py-1.5 rounded-xl text-left text-xs text-white/70 hover:text-white hover:bg-white/[0.06] cursor-pointer">
              <ListFilter aria-hidden className="w-4 h-4 flex-shrink-0" />
              <span className="truncate">{f.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
