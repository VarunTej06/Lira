import { SectionHeader, Collapsible } from './parts';
import { SprintRow } from './SprintRow';
import type { SidebarState } from './useSidebarState';

/** The Sprints list. */
export function SprintsSection(s: SidebarState) {
  const { sprintKeys, sprintCounts, activeSprint, onSelectSprint, onCreateSprint, onDeleteSprint, activeTab, sprintsExpanded, setSprintsExpanded, showAllSprints, setShowAllSprints, rowMenu, setRowMenu, visibleSprintKeys } = s;
  return (
    <>
      {/* ── Sprints Section ── */}
      <div className="py-2 border-b border-white/10">
        <SectionHeader
          title="Sprints"
          count={sprintKeys.length}
          expanded={sprintsExpanded}
          onToggle={() => setSprintsExpanded(!sprintsExpanded)}
          onAdd={onCreateSprint}
          addTitle="New sprint"
        />
        <Collapsible open={sprintsExpanded}>
          <div className="mt-0.5 px-2 space-y-0.5">
            {visibleSprintKeys.map(k => (
              <SprintRow
                key={k}
                sprintKey={k}
                counts={sprintCounts[k] || { done: 0, total: 0 }}
                active={activeSprint === k && activeTab === 'SprintDetail'}
                rowMenu={rowMenu}
                setRowMenu={setRowMenu}
                onSelectSprint={onSelectSprint}
                onDeleteSprint={onDeleteSprint}
              />
            ))}
            {sprintKeys.length > visibleSprintKeys.length || showAllSprints ? (
              <button type="button"
                onClick={() => setShowAllSprints(v => !v)}
                className="w-full text-left px-2.5 py-1 text-2xs text-white/60 hover:text-white cursor-pointer"
              >
                {showAllSprints ? 'Show fewer' : `Show all ${sprintKeys.length} sprints`}
              </button>
            ) : null}
          </div>
        </Collapsible>
      </div>
    </>
  );
}
