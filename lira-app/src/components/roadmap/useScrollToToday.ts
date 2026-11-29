import { useLayoutEffect, type RefObject } from 'react';
import { useLatest } from '../../hooks/useLatest';

/**
 * Scrolls a calendar so today sits about a quarter in from the left. It runs only when `trigger` changes (the Today button,
 * or a zoom change), not on every redraw, which is why the position is read through a ref.
 */
export function useScrollToToday(scrollRef: RefObject<HTMLDivElement | null>, todayX: number, trigger: string | number) {
  const latestTodayX = useLatest(todayX);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = Math.max(0, latestTodayX.current - el.clientWidth * 0.25);
  }, [scrollRef, latestTodayX, trigger]);
}
