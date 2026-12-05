import { useEffect } from 'react';
import { currentTimeMs } from '../utils/clock';
import { ignoresShortcut, NO_PENDING, nextShortcut, type ShortcutAction } from '../utils/shortcuts';
import { useLatest } from './useLatest';

/** Listens for the single-key shortcuts in `utils/shortcuts.ts` anywhere on the page and runs the matching handler. */
export function useKeyboardShortcuts(handlers: Record<ShortcutAction, () => void>): void {
  const latest = useLatest(handlers);
  useEffect(() => {
    let pending = NO_PENDING;
    const onKey = (e: KeyboardEvent) => {
      if (ignoresShortcut(e)) { pending = NO_PENDING; return; }
      const next = nextShortcut(pending, e.key, currentTimeMs());
      pending = next.pending;
      if (!next.action) return;
      e.preventDefault();
      latest.current[next.action]();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [latest]);
}
