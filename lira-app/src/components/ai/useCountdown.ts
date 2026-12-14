import { useEffect, useState } from 'react';
import { currentTimeMs } from '../../utils/clock';

const TICK_MS = 5000;

/** How long is left until an ISO time, in milliseconds (0 once it has passed). It re-reads the clock every few seconds. */
export function useCountdown(until: string): number {
  const [now, setNow] = useState(currentTimeMs);
  useEffect(() => {
    const id = setInterval(() => setNow(currentTimeMs()), TICK_MS);
    return () => clearInterval(id);
  }, []);
  const end = Date.parse(until);
  return Number.isNaN(end) ? 0 : Math.max(0, end - now);
}

/** "less than a minute", "9 minutes", "23 hours": coarse on purpose, the clock ticks every few seconds. */
export function timeLeftText(ms: number): string {
  const minutes = Math.ceil(ms / 60000);
  if (minutes <= 1) return 'less than a minute';
  if (minutes < 60) return `${minutes} minutes`;
  const hours = Math.floor(minutes / 60);
  return `${hours} hour${hours === 1 ? '' : 's'}`;
}
