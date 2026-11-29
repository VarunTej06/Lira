import { useState, useRef, useEffect } from 'react';

/** Which sidebar menu is open (a space row, a project or sprint row, or the hidden-spaces header) and closing it on an outside click. */
export function useSidebarMenus() {
  const [hiddenHeaderMenuOpen, setHiddenHeaderMenuOpen] = useState(false);
  const hiddenMenuRef = useRef<HTMLDivElement>(null);

  const [openMenuId, setOpenMenuId] = useState<number | null>(null);
  // Menu of a project or sprint row ("project:<id>" / "sprint:<YYYY-MM>")
  const [rowMenu, setRowMenu] = useState<string | null>(null);

  // Any open row menu closes when you click anywhere else, or press Escape
  const openMenuKey = openMenuId !== null ? `space:${openMenuId}` : rowMenu;
  useEffect(() => {
    if (!openMenuKey) return;
    const close = () => { setOpenMenuId(null); setRowMenu(null); };
    const onDown = (e: MouseEvent) => {
      const root = (e.target as Element | null)?.closest?.('[data-menu-root]');
      if (!root || root.getAttribute('data-menu-root') !== openMenuKey) close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [openMenuKey]);
  useEffect(() => {
    if (!hiddenHeaderMenuOpen) return;
    const handleClick = (e: MouseEvent) => {
      const t = e.target as Element;
      if (hiddenMenuRef.current && !hiddenMenuRef.current.contains(t) && !t.closest?.('[data-floating]')) {
        setHiddenHeaderMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [hiddenHeaderMenuOpen]);

  return { openMenuId, setOpenMenuId, rowMenu, setRowMenu, openMenuKey, hiddenHeaderMenuOpen, setHiddenHeaderMenuOpen, hiddenMenuRef };
}
