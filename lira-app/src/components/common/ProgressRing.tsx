import { motion } from './motionPresets';

interface Props {
  /** 0 to 100. */
  percent: number;
  /** What a screen reader says, for example "88% done". */
  label: string;
  /** Tailwind classes for the background disc and the track, then the arc. */
  discClass: string;
  trackClass: string;
  arcClass: string;
}

/**
 * A ring that fills to a percentage with the whole percent in its centre.
 * The ring is 64px with a 4/48 stroke, leaving about 50px inside; "100%" in text-sm bold is about 36px,
 * so even three digits keep clear of the arc.
 */
export function ProgressRing({ percent, label, discClass, trackClass, arcClass }: Props) {
  const shown = Math.round(Math.max(0, Math.min(100, percent)));
  return (
    <div role="img" aria-label={label} data-percent={percent} className={`relative w-16 h-16 rounded-full flex-shrink-0 ${discClass}`}>
      <svg viewBox="0 0 48 48" className="w-full h-full -rotate-90" aria-hidden="true">
        <circle cx="24" cy="24" r="21" fill="none" strokeWidth="4" className={trackClass} />
        <motion.circle cx="24" cy="24" r="21" fill="none" strokeWidth="4" strokeLinecap="round" className={arcClass} initial={{ pathLength: 0 }} animate={{ pathLength: Math.max(0.001, shown / 100) }} transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }} />
      </svg>
      <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center text-sm font-bold leading-none tabular-nums text-lira-text">
        {shown}%
      </span>
    </div>
  );
}
