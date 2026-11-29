/**
 * The value, known to be there (a stored ticket's id, an element a test just rendered). Throws a plain error naming the gap
 * when it is not, instead of failing later on `undefined` somewhere else, as a `!` assertion would.
 */
export function must<T>(value: T, what = 'value'): NonNullable<T> {
  if (value === null || value === undefined) throw new Error(`Expected a ${what}, got ${value}`);
  return value;
}
