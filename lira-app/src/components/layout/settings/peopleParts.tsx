export const INPUT = 'w-full px-3 py-2 text-sm border border-lira-border rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-lira-blue focus:border-lira-blue';

/** The reason a form was refused, shown next to the field and announced to screen readers. */
export function Problem({ text }: { text: string }) {
  return text ? <p role="alert" className="text-xs text-red-600 mt-1">{text}</p> : null;
}
