/** For `.catch(...)` on a promise nobody awaits: a rejection is logged once with what was being done, never dropped and never thrown into the page. */
export const reportError = (what: string) => (error: unknown): void => { console.error(`[Lira] ${what}`, error); };
