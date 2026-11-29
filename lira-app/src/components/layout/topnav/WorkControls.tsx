import { Plus } from 'lucide-react';
import type { Issue } from '../../../types/issue';
import type { Space } from '../../../types/space';
import { YourWorkDropdown } from './YourWorkDropdown';
import { FiltersDropdown } from './FiltersDropdown';
import { OmniSearch } from './OmniSearch';

interface WorkControlsProps {
  issues: Issue[];
  spaces: Space[];
  onCreateIssue?: () => void;
  onSelectIssue?: (issue: Issue) => void;
  onApplyFilter?: (filter: string) => void;
  onNavigateToFilters?: () => void;
}

/** The working controls of the top bar, in one dark box: your work, filters, search and Create. */
export function WorkControls({ issues, spaces, onCreateIssue, onSelectIssue, onApplyFilter, onNavigateToFilters }: WorkControlsProps) {
  return (
    <div className="flex-[0_1_auto] min-w-0 h-14 rounded-2xl bg-lira-nav border border-white/[0.08] flex items-center px-3 gap-2">
      <div className="hidden md:flex items-center gap-0.5">
        <YourWorkDropdown issues={issues} spaces={spaces} onSelectIssue={onSelectIssue} />
        <FiltersDropdown
          onApplyFilter={onApplyFilter}
          onNavigateToFilters={onNavigateToFilters}
        />
      </div>
      <OmniSearch issues={issues} spaces={spaces} onSelectIssue={onSelectIssue} />
      <button type="button"
        onClick={onCreateIssue}
        className="flex items-center gap-1.5 px-4 py-2 bg-lira-blue hover:bg-lira-blue-hover text-lira-on-blue text-sm font-semibold rounded-xl transition-colors duration-150 ml-1 cursor-pointer"
        title="Create a ticket. You'll choose the space"
      >
        <Plus className="w-4 h-4" />
        <span className="hidden sm:inline">Create</span>
      </button>
    </div>
  );
}
