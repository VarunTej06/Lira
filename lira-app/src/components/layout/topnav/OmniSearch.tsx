import type React from 'react';
import { useState, useRef, useMemo } from 'react';
import type { Issue } from '../../../types/issue';
import type { Space } from '../../../types/space';
import { useClickOutside, fuzzyMatch } from './shared';
import { OmniInput, PhoneSearchButton } from './OmniInput';
import { OmniResults } from './OmniResults';
import { useSearchHotkey } from './useSearchHotkey';
import { groupBySpaceName, searchIssues, spacesById, stepIndex } from '../../../utils/navSearch';
import { useMediaQuery } from '../../../hooks/useMediaQuery';
import { useResetWhen } from '../../../hooks/useResetWhen';

export const OmniSearch: React.FC<{
  issues: Issue[];
  spaces: Space[];
  onSelectIssue?: (issue: Issue) => void;
}> = ({ issues, spaces, onSelectIssue }) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);
  // On a phone the search is a button; tapping it opens the search box across the top of the screen.
  const phone = useMediaQuery('(max-width: 639px)');
  const [phoneOpen, setPhoneOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  useClickOutside(containerRef, () => { setOpen(false); setPhoneOpen(false); });

  const spaceMap = useMemo(() => spacesById(spaces), [spaces]);

  useSearchHotkey(inputRef, setOpen);

  const results = useMemo(() => searchIssues(issues, query, fuzzyMatch), [issues, query]);

  useResetWhen([results], () => setSelectedIdx(0));

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open || results.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx(i => stepIndex(i, results.length, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx(i => stepIndex(i, results.length, -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = results[selectedIdx];
      if (target) {
        onSelectIssue?.(target);
        setQuery('');
        setOpen(false);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const grouped = useMemo(() => groupBySpaceName(results, spaceMap), [results, spaceMap]);

  if (phone && !phoneOpen) {
    return <PhoneSearchButton onOpen={() => { setPhoneOpen(true); window.setTimeout(() => inputRef.current?.focus(), 50); }} />;
  }

  return (
    <div ref={containerRef} className={phone ? 'fixed left-3 right-3 top-3 z-[70] bg-lira-nav rounded-2xl p-2 border border-white/10' : 'flex-[1_1_20rem] min-w-0 max-w-xs mx-1 sm:mx-2 relative'}>
      <OmniInput
        inputRef={inputRef}
        query={query}
        onChange={value => { setQuery(value); setOpen(true); }}
        onFocus={() => { if (query.trim()) setOpen(true); }}
        onKeyDown={handleKeyDown}
        onClear={() => { setQuery(''); setOpen(false); }}
      />

      {open && results.length > 0 && (
        <OmniResults
          grouped={grouped}
          spaceMap={spaceMap}
          selectedIdx={selectedIdx}
          onPick={issue => { onSelectIssue?.(issue); setQuery(''); setOpen(false); }}
        />
      )}
    </div>
  );
};
