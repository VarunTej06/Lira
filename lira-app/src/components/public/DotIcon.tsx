const STEP = 6;

/** A small icon made of dots, drawn from rows of text: `#` is a dot, `.` is empty. */
/** The centre of each `#`, keyed by its column and row, which is what makes it that dot. */
function dotsOf(rows: readonly string[]): { key: string; cx: number; cy: number }[] {
  const dots: { key: string; cx: number; cy: number }[] = [];
  rows.forEach((row, y) => { [...row].forEach((cell, x) => { if (cell === '#') dots.push({ key: `${x}-${y}`, cx: x * STEP + STEP / 2, cy: y * STEP + STEP / 2 }); }); });
  return dots;
}

export function DotIcon({ rows, className = 'w-14 h-14' }: { rows: readonly string[]; className?: string }) {
  const width = Math.max(...rows.map(r => r.length));
  return (
    <svg viewBox={`0 0 ${width * STEP} ${rows.length * STEP}`} aria-hidden="true" className={`${className} fill-logo-gold`}>
      {dotsOf(rows).map(d => <circle key={d.key} cx={d.cx} cy={d.cy} r="2.1" />)}
    </svg>
  );
}
