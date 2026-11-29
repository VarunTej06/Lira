import { useEffect, type RefObject } from 'react';
import { isEditable } from '../../../utils/isEditable';

/** Ctrl+K (or Cmd+K), or "/" outside a text field, focuses the search box and opens its results. */
export function useSearchHotkey(inputRef: RefObject<HTMLInputElement>, setOpen: (open: boolean) => void) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const inInput = isEditable(document.activeElement); // also the comment and description editors, which are not <input>s
      const hotkey = ((e.ctrlKey || e.metaKey) && e.key === 'k') || (e.key === '/' && !inInput);
      if (!hotkey) return;
      e.preventDefault();
      inputRef.current?.focus();
      setOpen(true);
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [inputRef, setOpen]);
}
