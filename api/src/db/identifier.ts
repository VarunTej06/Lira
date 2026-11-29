const SAFE = /^[a-z0-9_]+$/;

/** A database name for CREATE/DROP DATABASE, which cannot take a parameter. Only lower-case letters, digits and underscore pass, so nothing can escape the quotes. */
export function quoteIdent(name: string): string {
  if (!SAFE.test(name)) throw new Error('Unsafe SQL identifier');
  return `"${name}"`;
}
