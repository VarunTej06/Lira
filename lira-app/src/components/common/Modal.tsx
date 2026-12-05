import type React from 'react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from './motionPresets';
import { dialogBackdrop, dialogPanel } from './motionPresets';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  full: 'max-w-[95vw]',
};

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  size = 'md',
  className = '',
}) => {
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  return createPortal(
    <AnimatePresence>
    {isOpen && (
    <motion.div
      key="modal"
      ref={overlayRef}
      {...dialogBackdrop}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60"
      onClick={(e) => { if (e.target === overlayRef.current) onClose(); }}
    >
      <motion.div
        {...dialogPanel}
        role="dialog" aria-modal="true" aria-label={title}
        className={`
          bg-white rounded-xl w-full
          flex flex-col overflow-hidden text-lira-text
          ${SIZE_CLASSES[size]} ${className}
        `}
        style={{ maxHeight: '90vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        {title && (
          <div className="flex items-center justify-between px-6 py-4 border-b border-lira-border flex-shrink-0 bg-white">
            <h2 className="text-base font-bold text-lira-text">{title}</h2>
            <button aria-label="Close" type="button"
              onClick={onClose}
              className="p-1 rounded-lg hover:bg-gray-100 text-lira-muted hover:text-lira-text transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <div className="flex-1 overflow-auto bg-white">
          {children}
        </div>
      </motion.div>
    </motion.div>
    )}
    </AnimatePresence>,
    document.body
  );
};
