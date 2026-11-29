import { useCallback, useState } from 'react';

/**
 * A ref for a field that should take the focus when it appears: the first field of a dialog or form the person has just opened,
 * or an inline editor they have just switched on. Same as the `autoFocus` attribute (focus once, when the element mounts), but
 * stated in code so it is clear it only follows the person's own action, never a page load.
 * `when` is read once, when the component first renders, as `autoFocus={cond}` is.
 */
export function useFocusOnMount<T extends HTMLElement>(when = true): (el: T | null) => void {
  const [focusOnMount] = useState(when);
  return useCallback((el: T | null) => { if (el && focusOnMount) el.focus(); }, [focusOnMount]);
}
