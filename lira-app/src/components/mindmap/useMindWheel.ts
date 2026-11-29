import { useEffect, type RefObject } from 'react';
import { useLatest } from '../../hooks/useLatest';

interface Args {
  wrap: RefObject<HTMLDivElement | null>;
  zoomBy: (factor: number, x: number, y: number) => void;
  /** Where the middle of the drawing sits inside the element. */
  originX: number;
  originY: number;
}

/**
 * The wheel and a pinch zoom the drawing only. React's own wheel handler is passive and cannot stop the page from zooming,
 * so this is a plain listener.
 */
export function useMindWheel({ wrap, zoomBy, originX, originY }: Args) {
  const latest = useLatest({ zoomBy, originX, originY });
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect(); const { zoomBy: zoom, originX: ox, originY: oy } = latest.current;
      zoom(e.ctrlKey ? Math.exp(-e.deltaY * 0.012) : e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left - ox, e.clientY - r.top - oy);
    };
    const noGesture = (e: Event) => e.preventDefault(); // Safari's own pinch of the page
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('gesturestart', noGesture); el.addEventListener('gesturechange', noGesture);
    return () => { el.removeEventListener('wheel', wheel); el.removeEventListener('gesturestart', noGesture); el.removeEventListener('gesturechange', noGesture); };
  }, [latest, wrap]);
}
