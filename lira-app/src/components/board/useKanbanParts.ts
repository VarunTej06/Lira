import { useEffect, useState, type RefObject } from 'react';
import type { Issue } from '../../types/issue';
import { loadWipLimits } from './boardColumns';

/** The saved WIP limits, re-read whenever they change (here or in another tab). */
export function useWipLimits() {
  const [wipLimits, setWipLimits] = useState(loadWipLimits);
  useEffect(() => {
    const reload = () => setWipLimits(loadWipLimits());
    window.addEventListener('lira_wip_limits_changed', reload);
    window.addEventListener('storage', reload);
    return () => {
      window.removeEventListener('lira_wip_limits_changed', reload);
      window.removeEventListener('storage', reload);
    };
  }, []);
  return wipLimits;
}

/** The columns are at least as tall as the board and as the fullest column: measured again when the tickets or the window change. */
export function useBoardContentHeight(boardRef: RefObject<HTMLDivElement>, issues: Issue[], shown: Issue[]) {
  const [height, setHeight] = useState(700);
  useEffect(() => {
    const measure = () => {
      const el = boardRef.current;
      if (el) setHeight(Math.max(el.scrollHeight - 40, el.clientHeight - 40, 700));
    };
    measure();
    const timer = setTimeout(measure, 50);
    const observer = new ResizeObserver(measure);
    if (boardRef.current) observer.observe(boardRef.current);
    window.addEventListener('resize', measure);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [boardRef, issues, shown]);
  return height;
}
