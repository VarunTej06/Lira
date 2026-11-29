import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useResetWhen } from '../../../hooks/useResetWhen';

/** On a phone the sidebar is a drawer: closed until opened, closed again by going somewhere or pressing Escape. */
export function useSidebarDrawer(phone: boolean) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  useResetWhen([location.pathname, location.search], () => { setDrawerOpen(false); });
  useEffect(() => {
    if (!phone || !drawerOpen) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawerOpen(false); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [phone, drawerOpen]);
  return [drawerOpen, setDrawerOpen] as const;
}
