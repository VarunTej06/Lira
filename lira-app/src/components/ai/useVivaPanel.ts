import { useEffect, useRef } from 'react';

interface VivaPanelOptions {
  isOpen: boolean;
  showSettings: boolean;
  maximized: boolean;
  setMaximized: (maximized: boolean) => void;
  onClose: () => void;
  /** The conversation and whether a reply is pending: when either changes the view scrolls to the end. */
  messages: unknown;
  loading: boolean;
  /** The changes Viva proposed: when one is confirmed or undone its card changes size, so the view follows. */
  proposals?: unknown;
}

/** The chat panel's behaviour: focus the message box on open, follow the conversation, and let Escape leave the maximised view before closing. */
export function useVivaPanel({ isOpen, showSettings, maximized, setMaximized, onClose, messages, loading, proposals }: VivaPanelOptions) {
  const messagesEnd = useRef<HTMLDivElement>(null);
  const inputBox = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && !showSettings) setTimeout(() => inputBox.current?.focus(), 200);
  }, [isOpen, showSettings, maximized]);

  useEffect(() => {
    messagesEnd.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, maximized, proposals]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (maximized) setMaximized(false); else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, maximized, setMaximized, onClose]);

  return { messagesEnd, inputBox };
}
