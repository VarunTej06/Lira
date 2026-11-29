import type React from 'react';

/**
 * Makes a clickable row or card usable from the keyboard too: it gets a Tab stop, is announced as a button,
 * and Enter or Space does what a click does. Keys pressed in a control inside the row (a button, a field) are left to that control.
 *
 *   <div {...pressable(() => onOpen(issue))} className="...">
 */
export function pressable(onPress: (e: React.SyntheticEvent) => void) {
  return {
    role: 'button' as const,
    tabIndex: 0,
    onClick: onPress,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault(); // Space would otherwise scroll the page
      onPress(e);
    },
  };
}
