import type React from 'react';
import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { ConfirmDeleteContent, ConfirmDeleteFooter } from './ConfirmDeleteParts';
import { useResetWhen } from '../../hooks/useResetWhen';
import { reportError } from '../../utils/reportError';

interface ConfirmDeleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  issueKey: string;
  issueTitle?: string;
  childCount?: number;
  isEpic?: boolean;
}

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  issueKey,
  issueTitle,
  childCount = 0,
  isEpic = false,
}) => {
  const [isDeleting, setIsDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  useResetWhen([isOpen], () => { if (!isOpen) { setIsDeleting(false); setFailed(false); } });

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isDeleting, onClose]);

  if (!isOpen) return null;

  const handleDelete = async () => {
    setIsDeleting(true);
    setFailed(false);
    try {
      await onConfirm();
    } catch (error) {
      reportError('delete ticket')(error);
      setFailed(true);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 animate-fade-in"
    >
      <button type="button" tabIndex={-1} aria-label="Close" onClick={() => { if (!isDeleting) onClose(); }} className="absolute inset-0 cursor-default" />
      <div
        className="relative bg-white rounded-xl border border-lira-border w-full max-w-md overflow-hidden animate-scale-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-delete-title"
      >
        {/* Top red danger accent line */}
        <div className="h-1 bg-red-600 w-full" />

        <div className="p-6">
          <div className="flex items-start gap-4">
            {/* Warning Icon with soft red halo */}
            <div className="w-11 h-11 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0 text-red-600 ring-4 ring-red-50">
              <AlertTriangle className="w-5 h-5" />
            </div>

            <ConfirmDeleteContent issueKey={issueKey} issueTitle={issueTitle} childCount={childCount} isEpic={isEpic} isDeleting={isDeleting} onClose={onClose} />
          </div>
          {failed && <p role="alert" className="mt-3 text-xs font-medium text-red-700">Could not delete. Try again.</p>}
        </div>

        <ConfirmDeleteFooter isDeleting={isDeleting} onClose={onClose} onDelete={handleDelete} />
      </div>
    </div>
  );
};

