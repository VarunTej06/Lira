import type { Issue } from '../../../types/issue';
import type { Space } from '../../../types/space';

interface OmniResultsProps {
  grouped: Record<string, Issue[]>;
  spaceMap: Record<number, Space>;
  selectedIdx: number;
  onPick: (issue: Issue) => void;
}

/** The dropdown under the search box: results grouped by space, with the keyboard hints. */
export function OmniResults({ grouped, spaceMap, selectedIdx, onPick }: OmniResultsProps) {
  let flatIdx = 0;
  return (
    <div className="absolute top-full left-0 right-0 mt-1.5 bg-lira-nav border border-white/10 rounded-2xl z-50 animate-scale-in origin-top-left overflow-hidden transition-all duration-150 animate-scale-in">
      <div className="max-h-72 overflow-y-auto py-1">
        {Object.entries(grouped).map(([spaceName, spaceIssues]) => (
          <div key={spaceName}>
            <div className="px-3 py-1.5 text-3xs font-semibold text-white/40 uppercase tracking-wider">{spaceName}</div>
            {spaceIssues.map(issue => {
              const idx = flatIdx++;
              return (
                <button type="button"
                  key={issue.key}
                  onClick={() => onPick(issue)}
                  className={`w-full flex items-center gap-2 px-3 py-2 text-left transition-all duration-150 cursor-pointer ${
                    selectedIdx === idx ? 'bg-white/15' : 'hover:bg-white/10'
                  }`}
                >
                  <span className="text-3xs font-mono text-lira-nav-accent font-bold flex-shrink-0">{issue.key}</span>
                  <span className="text-xs text-white/80 truncate flex-1">{issue.title}</span>
                  <span className="text-3xs text-white/30 flex-shrink-0 hidden sm:block">{spaceMap[issue.spaceId]?.name}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="border-t border-white/10 px-3 py-1.5 flex gap-3 text-3xs text-white/30">
        <span><kbd className="font-mono">↑↓</kbd> navigate</span>
        <span><kbd className="font-mono">Enter</kbd> open</span>
        <span><kbd className="font-mono">Esc</kbd> close</span>
      </div>
    </div>
  );
}
