/** A person a ticket of a space may be given to, as the hosted server lists them. */
export interface Assignable { userId: string; name: string }
export type AssigneeChoice = { ok: true; id: string | null } | { ok: false; message: string };

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The user id for an assignee typed or picked as a name. The server stores ids, so a name is only sent once it is certain whom it means:
 * an empty name unassigns, exactly one person with that name is that person, and anyone else is refused, never guessed.
 */
export function resolveAssignee(name: string | undefined, people: readonly Assignable[]): AssigneeChoice {
  const wanted = (name ?? '').trim();
  if (!wanted) return { ok: true, id: null };
  const found = people.filter(p => same(p.name, wanted));
  if (found.length === 1) return { ok: true, id: found[0].userId };
  if (found.length > 1) return { ok: false, message: `Two people are called ${wanted}: choose them from the list.` };
  return { ok: false, message: `${wanted} can't be given tickets in this space.` };
}

/** The assignee names that cannot be matched to one person, each once, for the import's "left unassigned" note. */
export function unmatchedNames(names: readonly (string | undefined)[], people: readonly Assignable[]): string[] {
  const bad = names.filter((n): n is string => !!n?.trim() && !resolveAssignee(n, people).ok);
  return [...new Set(bad.map(n => n.trim()))];
}
