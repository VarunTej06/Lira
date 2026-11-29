import type React from 'react';
import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Attachment } from '../../types/issue';
import { readAttachment } from '../../utils/attachments';
import { AnimatePresence, motion } from '../common/motionPresets';
import { dialogBackdrop, dialogPanel } from '../common/motionPresets';
import { useResetWhen } from '../../hooks/useResetWhen';
import { PickerHeader, PickerFooter, SourceNav, ComputerPane, LinkPane, type SourceId } from './AttachPickerParts';
import { cleanUrl, linkAttachment, useEscapeToClose } from './attachPickerRules';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Called with the files and links the person chose. */
  onAdd: (items: Attachment[]) => void;
}

/** The "add attachment" window: choose where the file is, pick it, review it, attach it. */
export const AttachPicker: React.FC<Props> = ({ open, onClose, onAdd }) => {
  const [source, setSource] = useState<SourceId>('computer');
  const [staged, setStaged] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkName, setLinkName] = useState('');
  const [busy, setBusy] = useState(false);

  useResetWhen([open], () => {
    if (!open) return;
    setSource('computer'); setStaged([]); setLinkUrl(''); setLinkName(''); setBusy(false); setDragging(false);
  });

  useEscapeToClose(open, onClose);

  const stage = useCallback((list: FileList | File[] | null) => {
    if (!list) return;
    setStaged(prev => [...prev, ...Array.from(list)]);
  }, []);

  const url = cleanUrl(linkUrl);
  const isLinkSource = source !== 'computer';
  const canAttach = isLinkSource ? !!url : staged.length > 0;

  const attach = async () => {
    if (!canAttach || busy) return;
    setBusy(true);
    try {
      if (isLinkSource && url) {
        onAdd([linkAttachment(url, linkName, source)]);
      } else {
        const items: Attachment[] = [];
        for (const f of staged) items.push((await readAttachment(f)).attachment);
        onAdd(items);
      }
      onClose();
    } finally { setBusy(false); }
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="attach-picker"
          {...dialogBackdrop}
          className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-black/60"
          onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}
        >
          <motion.div
            {...dialogPanel}
            role="dialog" aria-modal="true" aria-label="Add attachment" data-testid="attach-picker"
            className="bg-white rounded-xl border border-lira-border w-full max-w-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <PickerHeader onClose={onClose} />

            <div className="flex flex-col sm:flex-row min-h-0 flex-1">
              <SourceNav source={source} onPick={setSource} />

              <div className="flex-1 min-w-0 p-5 overflow-y-auto">
                {source === 'computer' ? (
                  <ComputerPane staged={staged} setStaged={setStaged} stage={stage} dragging={dragging} setDragging={setDragging} />
                ) : (
                  <LinkPane source={source} linkUrl={linkUrl} setLinkUrl={setLinkUrl} linkName={linkName} setLinkName={setLinkName} url={url} onSubmit={() => void attach()} />
                )}
              </div>
            </div>

            <PickerFooter label={isLinkSource ? 'Add link' : staged.length > 1 ? `Attach ${staged.length} files` : 'Attach'} disabled={!canAttach || busy} onClose={onClose} onAttach={() => void attach()} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
