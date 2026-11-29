import { useState, useEffect } from 'react';
import { notifySaved } from '../common/savedToastStore';
import { type SidebarConfig, DEFAULT_NAV_ORDER, DEFAULT_SECTION_ORDER, loadSidebarConfig, CONFIG_VERSION, DEFAULT_VISIBILITY } from './sidebarConfig';
import { useResetWhen } from '../../hooks/useResetWhen';
import { appStorage } from '../../utils/appStorage';

export type SidebarSection = 'nav' | 'sections';

/** The draft layout of the "Customise your sidebar" dialog: orders, visibility, the open row menu, and save/reset. */
export function useSidebarDraft(isOpen: boolean, onClose: () => void, onSave?: (config: SidebarConfig) => void) {
  const initial = loadSidebarConfig();
  const [navOrder, setNavOrder] = useState<string[]>(initial.navOrder);
  const [sectionOrder, setSectionOrder] = useState<string[]>(initial.sectionOrder);
  const [visibility, setVisibility] = useState<Record<string, boolean>>(initial.visibility);

  // Re-read the saved layout each time the dialog opens, so Cancel really discards edits
  useResetWhen([isOpen], () => {
    if (!isOpen) return;
    const cfg = loadSidebarConfig();
    setNavOrder(cfg.navOrder);
    setSectionOrder(cfg.sectionOrder);
    setVisibility(cfg.visibility);
  });

  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [draggedKey, setDraggedKey] = useState<string | null>(null);

  // An open "..." menu closes on a click anywhere else (or Escape), not only on its own button
  useEffect(() => {
    if (!openMenuKey) return;
    const away = (e: MouseEvent) => {
      const holder = (e.target as Element | null)?.closest?.('[data-sidebar-menu]');
      if (holder?.getAttribute('data-sidebar-menu') !== openMenuKey) setOpenMenuKey(null);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpenMenuKey(null); } };
    document.addEventListener('mousedown', away, true);
    document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', away, true); document.removeEventListener('keydown', esc, true); };
  }, [openMenuKey]);

  const toggleVisibility = (key: string) => {
    if (key === 'forYou') return; // locked: it is always shown
    setVisibility(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const moveItem = (section: SidebarSection, fromIdx: number, toIdx: number) => {
    const setter = section === 'nav' ? setNavOrder : setSectionOrder;
    const length = section === 'nav' ? navOrder.length : sectionOrder.length;
    if (section === 'nav' && (fromIdx === 0 || toIdx === 0)) return; // 'forYou' stays at top
    if (toIdx < 0 || toIdx >= length) return;
    setter(prev => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
    setOpenMenuKey(null);
  };

  const handleResetDefaults = () => {
    setNavOrder(DEFAULT_NAV_ORDER);
    setSectionOrder(DEFAULT_SECTION_ORDER);
    setVisibility(DEFAULT_VISIBILITY);
  };

  const handleSave = () => {
    const finalConfig: SidebarConfig = { version: CONFIG_VERSION, navOrder, sectionOrder, visibility };
    let previous = '';
    try {
      const raw = appStorage.get('lira_sidebar_customization');
      const base = raw ? JSON.parse(raw) : { navOrder: DEFAULT_NAV_ORDER, sectionOrder: DEFAULT_SECTION_ORDER, visibility: DEFAULT_VISIBILITY };
      previous = JSON.stringify([base.navOrder, base.sectionOrder, base.visibility]);
    } catch { /* treat as changed */ }
    if (previous === JSON.stringify([navOrder, sectionOrder, visibility])) { onClose(); return; }
    appStorage.set('lira_sidebar_customization', JSON.stringify(finalConfig));
    onSave?.(finalConfig);
    notifySaved('Sidebar saved');
    onClose();
  };

  return { navOrder, sectionOrder, visibility, openMenuKey, setOpenMenuKey, draggedKey, setDraggedKey, toggleVisibility, moveItem, handleResetDefaults, handleSave };
}

export type SidebarDraft = ReturnType<typeof useSidebarDraft>;
