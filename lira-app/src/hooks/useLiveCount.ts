import { useEffect, useState } from 'react';
import { LIVE_EVENT, type NoteKind } from '../services/hostedLive';

/**
 * How many times the server has said, since this screen opened, that `kind` changed (hosted edition; always 0 in the local edition).
 * A screen that loads a list in an effect puts it in the effect's dependencies, so it loads again when someone else changes the list.
 */
export function useLiveCount(kind: NoteKind): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const hear = (e: Event) => { if (e instanceof CustomEvent && e.detail === kind) setCount(n => n + 1); };
    window.addEventListener(LIVE_EVENT, hear);
    return () => window.removeEventListener(LIVE_EVENT, hear);
  }, [kind]);
  return count;
}
