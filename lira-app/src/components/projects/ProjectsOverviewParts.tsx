import type React from 'react';
import { FolderKanban, Plus, Search, Layers, SlidersHorizontal } from 'lucide-react';
import { Button } from '../common/Button';
import type { Space } from '../../types/space';
import type { ProjectSort } from '../../utils/projectFilter';

export const ProjectsHeader: React.FC<{ total: number; onCreate: () => void }> = ({ total, onCreate }) => (
  <div className="bg-white border-b border-lira-border px-8 py-6 flex-shrink-0">
    <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
      <div>
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-lira-blue-light text-lira-blue flex items-center justify-center">
            <FolderKanban className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold text-lira-text tracking-tight">Projects</h1>
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">
            {total} Total
          </span>
        </div>
        <p className="text-xs text-lira-muted mt-1 max-w-xl">
          Directory of software engineering initiatives, technical architectures, environments, and Space associations.
        </p>
      </div>

      <div className="flex items-center gap-3">
        <Button variant="primary" onClick={onCreate} icon={<Plus className="w-4 h-4" />}>
          Create Project
        </Button>
      </div>
    </div>
  </div>
);

interface ToolbarProps {
  spaces: Space[];
  searchQuery: string;
  onSearch: (q: string) => void;
  spaceFilter: string;
  onSpaceFilter: (v: string) => void;
  sortBy: ProjectSort;
  onSort: (s: ProjectSort) => void;
}

const SELECT_CLASS = 'px-2.5 py-1.5 bg-white border border-lira-border rounded-lg text-lira-text cursor-pointer focus:outline-none focus:border-lira-blue';

export const ProjectsToolbar: React.FC<ToolbarProps> = ({ spaces, searchQuery, onSearch, spaceFilter, onSpaceFilter, sortBy, onSort }) => (
  <div className="bg-white/60 border-b border-lira-border px-8 py-3.5 flex-shrink-0">
    <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 flex-1 min-w-[260px] max-w-md">
        <div className="relative w-full">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => onSearch(e.target.value)}
            placeholder="Search projects by name, key, lead, or description..."
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-lira-border rounded-lg focus:outline-none focus:border-lira-blue transition-all"
          />
        </div>
      </div>

      <div className="flex items-center gap-3 text-xs">
        <div className="flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5 text-lira-muted" />
          <select
            aria-label="Filter by space"
            value={spaceFilter}
            onChange={e => onSpaceFilter(e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="all">All Spaces ({spaces.length})</option>
            {spaces.map(s => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.key})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <SlidersHorizontal className="w-3.5 h-3.5 text-lira-muted" />
          <select
            aria-label="Sort projects"
            value={sortBy}
            onChange={e => onSort(e.target.value as ProjectSort)}
            className={SELECT_CLASS}
          >
            <option value="recent">Recently Updated</option>
            <option value="name">Project Name (A-Z)</option>
            <option value="key">Key (Prefix)</option>
          </select>
        </div>
      </div>
    </div>
  </div>
);

interface EmptyProps { filtered: boolean; onClear: () => void; onCreate: () => void }

export const ProjectsEmpty: React.FC<EmptyProps> = ({ filtered, onClear, onCreate }) => (
  <div className="bg-white rounded-2xl border border-lira-border p-12 text-center max-w-md mx-auto my-8 space-y-4">
    <div className="w-14 h-14 rounded-2xl bg-lira-blue-light text-lira-blue mx-auto flex items-center justify-center text-2xl">
      <FolderKanban className="w-7 h-7" />
    </div>
    <div>
      <h3 className="text-base font-bold text-lira-text">No projects found</h3>
      <p className="text-xs text-lira-muted mt-1 leading-relaxed">
        {filtered
          ? 'No projects match your search criteria. Try clearing active filters.'
          : 'Get started by creating your first technical project.'}
      </p>
    </div>
    <div className="pt-2 flex justify-center gap-3">
      {filtered && (
        <Button variant="secondary" size="sm" onClick={onClear}>
          Clear Filters
        </Button>
      )}
      <Button variant="primary" size="sm" onClick={onCreate} icon={<Plus className="w-4 h-4" />}>
        Create Project
      </Button>
    </div>
  </div>
);
