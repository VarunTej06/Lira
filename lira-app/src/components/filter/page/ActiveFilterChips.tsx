import type { Dispatch, SetStateAction } from 'react';
import { SpaceIcon } from '../../common/SpaceIcon';
import { Zap } from 'lucide-react';
import type { FiltersState } from './useFiltersState';

/** One removable chip per chosen value of a facet. The full class names are listed so Tailwind sees them. */
function FacetChips({ values, setValues, prefix, chip, remove }: {
  values: string[]; setValues: Dispatch<SetStateAction<string[]>>; prefix: string; chip: string; remove: string;
}) {
  return values.map(value => (
    <span key={value} className={chip}>
      {prefix}{value}
      <button type="button" aria-label={`Remove ${prefix}${value}`} onClick={() => setValues(prev => prev.filter(x => x !== value))} className={`${remove} ml-0.5`}>×</button>
    </span>
  ));
}

function SpaceChips({ s }: { s: FiltersState }) {
  const { onSelectSpace, selectedSpaces, setSelectedSpaces, spaceMap } = s;
  return selectedSpaces.map(id => (
    <span
      key={id}
      className="inline-flex items-center gap-1 px-2 py-0.5 bg-lira-blue-light text-lira-text border border-lira-border rounded-md text-2xs font-medium"
    >
      <button
        type="button"
        onClick={() => onSelectSpace?.(id)}
        className="inline-flex items-center gap-1 hover:underline cursor-pointer"
        title={`Open ${spaceMap[id]?.name || id} board`}
      >
        <SpaceIcon icon={spaceMap[id]?.icon} className="w-3 h-3" />
        <span>{spaceMap[id]?.name || id}</span>
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setSelectedSpaces(prev => prev.filter(x => x !== id));
        }}
        className="hover:text-lira-text ml-0.5 text-lira-blue font-bold cursor-pointer"
        title="Remove filter"
        aria-label={`Remove filter ${spaceMap[id]?.name || id}`}
      >
        ×
      </button>
    </span>
  ));
}

/** The filters in use, as removable chips. */
export function ActiveFilterChips(s: FiltersState) {
  const { selectedStatuses, setSelectedStatuses, selectedPriorities, setSelectedPriorities, selectedTypes, setSelectedTypes, selectedAssignees, setSelectedAssignees, selectedLabels, setSelectedLabels, selectedTeam, setSelectedTeam, isRecentOnly, setIsRecentOnly, clearAllFilters, activeFiltersCount } = s;
  if (activeFiltersCount === 0) return null;
  return (
    <div className="flex items-center gap-1.5 flex-wrap mt-2.5 px-1">
      <span className="text-2xs text-lira-muted font-medium">Applied:</span>

      {isRecentOnly && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded-md text-2xs font-medium">
          <Zap className="w-3 h-3 text-amber-600" />
          Updated in last 7 days
          <button type="button" aria-label="Remove recent filter" onClick={() => setIsRecentOnly(false)} className="hover:text-amber-950 ml-0.5">×</button>
        </span>
      )}

      <SpaceChips s={s} />
      <FacetChips values={selectedStatuses} setValues={setSelectedStatuses} prefix="Status: " chip="inline-flex items-center gap-1 px-2 py-0.5 bg-gray-100 text-gray-800 border border-gray-300 rounded-md text-2xs font-medium capitalize" remove="hover:text-black" />
      <FacetChips values={selectedPriorities} setValues={setSelectedPriorities} prefix="Priority: " chip="inline-flex items-center gap-1 px-2 py-0.5 bg-orange-50 text-orange-800 border border-orange-200 rounded-md text-2xs font-medium capitalize" remove="hover:text-orange-950" />
      <FacetChips values={selectedTypes} setValues={setSelectedTypes} prefix="Type: " chip="inline-flex items-center gap-1 px-2 py-0.5 bg-lira-blue-light text-lira-blue border border-lira-border rounded-md text-2xs font-medium capitalize" remove="hover:text-lira-text" />
      <FacetChips values={selectedAssignees} setValues={setSelectedAssignees} prefix="Assignee: " chip="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-md text-2xs font-medium" remove="hover:text-emerald-950" />
      <FacetChips values={selectedLabels} setValues={setSelectedLabels} prefix="#" chip="inline-flex items-center gap-1 px-2 py-0.5 bg-lira-blue-light text-lira-blue border border-lira-border rounded-md text-2xs font-mono" remove="hover:text-lira-text" />

      {selectedTeam !== 'all' && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-teal-50 text-teal-800 border border-teal-200 rounded-md text-2xs font-medium">
          Team: {selectedTeam}
          <button type="button" aria-label="Remove team filter" onClick={() => setSelectedTeam('all')} className="hover:text-teal-950 ml-0.5">×</button>
        </span>
      )}

      <button type="button"
        onClick={clearAllFilters}
        className="text-2xs text-lira-blue hover:underline ml-1 cursor-pointer font-medium"
      >
        Clear all
      </button>
    </div>
  );
}
