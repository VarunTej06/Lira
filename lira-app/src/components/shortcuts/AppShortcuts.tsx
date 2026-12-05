import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { showShortcuts } from '../../utils/shortcuts';
import { ShortcutsHelp } from './ShortcutsHelp';

/** The app's keyboard shortcuts (c, g then b, ?) and the list "?" opens. */
export function AppShortcuts({ onCreate, onBoard }: { onCreate: () => void; onBoard: () => void }) {
  useKeyboardShortcuts({ create: onCreate, board: onBoard, help: showShortcuts });
  return <ShortcutsHelp />;
}
