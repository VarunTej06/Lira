import { useEffect, useState } from 'react';
import { useCommandPalette } from '../command/useCommandPalette';
import type { Space } from '../../types/space';
import type { AppDialogsState } from './AppDialogs';

/** Which of the app shell's dialogs are open, plus the command palette (Ctrl+K) that is fetched once the first screen is up. */
export function useAppDialogs(): AppDialogsState & { openEditSpace: (space: Space) => void } {
  const palette = useCommandPalette();
  // Fetched quietly once the first screen is up, so the first Ctrl+K opens at once and a fast typist loses no letters
  useEffect(() => {
    const id = window.setTimeout(() => { void import('../command/AppCommandPalette'); }, 1500);
    return () => window.clearTimeout(id);
  }, []);
  const [showCreateSpace, setShowCreateSpace] = useState(false);
  const [editingSpace, setEditingSpace] = useState<Space | null>(null);
  const [showCreateSprint, setShowCreateSprint] = useState(false);
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [showAIChatbot, setShowAIChatbot] = useState(false);
  return {
    paletteOpen: palette.open, setPaletteOpen: palette.setOpen,
    showCreateSpace, setShowCreateSpace, editingSpace, setEditingSpace,
    showCreateSprint, setShowCreateSprint, showCreateProject, setShowCreateProject,
    showAIChatbot, setShowAIChatbot,
    openEditSpace: (space: Space) => { setEditingSpace(space); setShowCreateSpace(true); },
  };
}
