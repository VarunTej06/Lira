import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Which organisation's rows the database may show to the work in progress (row-level security, database/policies). A request under
 * /api/orgs/<id>/ sees that organisation only. 'all' is for the few things that work across organisations on purpose. With no scope at
 * all the database shows nothing from those tables, so a forgotten scope fails closed.
 */
export type Scope = { org: string } | 'all';

const current = new AsyncLocalStorage<Scope>();

/** Runs `work`, and everything it starts, with this scope. */
export const runInScope = <T>(scope: Scope, work: () => T): T => current.run(scope, work);
export const currentScope = (): Scope | undefined => current.getStore();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORG_ROUTE = /^\/api\/orgs\/([^/?#]+)(?:[/?#]|$)/;

/**
 * The scope of a request, from its path. An organisation's routes get that organisation, even before the access check runs: the check
 * itself reads only that organisation's memberships. A path that names something that is not an id gets no scope, so it sees nothing.
 * Every other route (signing in, the person's own account, accepting an invitation, Google's callback, health) may cross organisations.
 */
export function scopeForPath(path: string): Scope | undefined {
  const org = ORG_ROUTE.exec(path);
  if (!org) return 'all';
  return UUID.test(org[1]) ? { org: org[1].toLowerCase() } : undefined;
}

/** The two settings the database reads (functions/can_see_org.sql), for one transaction. */
export function scopeSettings(scope: Scope | undefined): [string, string] {
  if (scope === undefined) return ['', ''];
  return scope === 'all' ? ['all', ''] : ['org', scope.org];
}
