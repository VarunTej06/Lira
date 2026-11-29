import { useEffect, useRef, useState } from 'react';

/** The two small menus on a card ("..." and "Link to parent"): which is open, and a click outside closes it. */
export function useCardMenus() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const link = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen && !linkOpen) return;
    const away = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menu.current && !menu.current.contains(target)) setMenuOpen(false);
      if (link.current && !link.current.contains(target)) setLinkOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [menuOpen, linkOpen]);

  return { menuOpen, setMenuOpen, linkOpen, setLinkOpen, menu, link };
}
