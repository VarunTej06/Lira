import { Fragment, useEffect, useState } from 'react';
import { Modal } from '../common/Modal';
import { SHORTCUTS, SHOW_SHORTCUTS_EVENT } from '../../utils/shortcuts';

/** The list of keyboard shortcuts, opened by "?" or the Shortcuts item in a space's More menu. */
export function ShortcutsHelp() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(SHOW_SHORTCUTS_EVENT, show);
    return () => window.removeEventListener(SHOW_SHORTCUTS_EVENT, show);
  }, []);
  return (
    <Modal isOpen={open} onClose={() => setOpen(false)} title="Keyboard shortcuts" size="sm">
      <div className="p-6 space-y-4 text-ui text-lira-text">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 items-center">
          {SHORTCUTS.map(s => (
            <Fragment key={s.label}>
              <dt className="flex gap-1">
                {s.keys.map(k => <kbd key={k} className="min-w-6 px-1.5 py-0.5 rounded border border-lira-border bg-lira-bg text-center font-mono text-2xs">{k}</kbd>)}
              </dt>
              <dd>{s.label}</dd>
            </Fragment>
          ))}
        </dl>
        <p className="text-2xs text-lira-muted">Press the keys one after the other for a pair (g, then b). Shortcuts are off while you type in a field.</p>
      </div>
    </Modal>
  );
}
