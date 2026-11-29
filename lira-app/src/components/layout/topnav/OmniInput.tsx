import type React from 'react';
import { Search, X } from 'lucide-react';

interface OmniInputProps {
  inputRef: React.RefObject<HTMLInputElement>;
  query: string;
  onChange: (value: string) => void;
  onFocus: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  onClear: () => void;
}

/** The search box with its icon and the clear button (or the "/" hint when empty). */
export function OmniInput({ inputRef, query, onChange, onFocus, onKeyDown, onClear }: OmniInputProps) {
  return (
    <div className="relative">
      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/40" />
      <input
        ref={inputRef}
        type="text"
        placeholder="Search work items..."
        value={query}
        onChange={e => onChange(e.target.value)}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        className="w-full bg-white/10 text-white placeholder-white/40 text-xs rounded-xl pl-8 pr-7 py-2 border border-white/10 focus:outline-none focus:bg-white/15 focus:border-white/30 transition-all"
      />
      {query ? (
        <button aria-label="Clear search" title="Clear search" type="button"
          onClick={onClear}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
        >
          <X className="w-3 h-3" />
        </button>
      ) : (
        <kbd className="absolute right-2 top-1/2 -translate-y-1/2 text-3xs text-white/30 font-mono">/</kbd>
      )}
    </div>
  );
}

/** On a phone the search is a button; tapping it opens the search box across the top of the screen. */
export function PhoneSearchButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button"
      onClick={onOpen}
      aria-label="Search work items"
      className="flex-shrink-0 ml-auto w-9 h-9 rounded-xl bg-white/10 border border-white/10 text-white/70 flex items-center justify-center cursor-pointer"
    >
      <Search className="w-4 h-4" />
    </button>
  );
}
