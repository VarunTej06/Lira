/**
 * A list drawn in order, each item with a React key made from its own text, numbered when the text repeats
 * ("a", "b", "a#2"), and its position for layout. Unlike the position alone, the key stays with its item when
 * another item is added or removed before it, so React keeps the right element (and its state and animation).
 */
export function withKeys<T>(items: readonly T[], text: (item: T) => string = String): { key: string; item: T; index: number }[] {
  const seen = new Map<string, number>();
  return items.map((item, index) => {
    const t = text(item);
    const n = (seen.get(t) ?? 0) + 1;
    seen.set(t, n);
    return { key: n === 1 ? t : `${t}#${n}`, item, index };
  });
}

/** Keys for placeholders that are all alike (loading skeletons): they never move or change, so their number is who they are. */
export const placeholderKeys = (count: number, name: string): string[] => Array.from({ length: count }, (_, i) => `${name}-${i + 1}`);
