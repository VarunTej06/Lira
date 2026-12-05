import { useEffect, useState } from 'react';
import type { Assignable } from '../utils/assigneeIds';
import { listAssignable } from '../services/workspaceApi';
import { currentTimeMs } from '../utils/clock';
import { isHosted } from '../utils/edition';
import { initialsOf } from '../utils/hostedProfile';
import { activeOrg } from '../utils/hostedOrg';
import { loadProfile } from '../utils/userPrefs';
import { reportError } from '../utils/reportError';
import { useScopePeople } from './useScopePeople';

/** `userId` is set in the hosted edition only. */
export interface AssigneeOption { value: string; label: string; initials: string; userId?: string }

const NONE: AssigneeOption = { value: '', label: 'Unassigned', initials: '' };
const KEEP_MS = 60_000;
const known = new Map<string, { at: number; people: Promise<AssigneeOption[]> }>();

const fromName = (name: string): AssigneeOption => ({ value: name, label: `${name} (${initialsOf(name)})`, initials: initialsOf(name) });

/** The people a ticket of the space may be given to. Asked of the server once a minute at most, however many tickets on the screen ask. */
function peopleOf(org: string, spaceId: number): Promise<AssigneeOption[]> {
  const key = `${org}/${spaceId}`;
  const hit = known.get(key);
  if (hit && currentTimeMs() - hit.at < KEEP_MS) return hit.people;
  const people = (async () => {
    const r = await listAssignable(org, spaceId);
    if (!r.ok) { known.delete(key); throw new Error(r.message); } // a failed answer is not kept: the next ask tries again
    return r.data.map(p => ({ ...fromName(p.name), userId: p.userId }));
  })();
  known.set(key, { at: currentTimeMs(), people });
  return people;
}

/** The same cached list as `useAssignees`, as names and ids, for the places that turn a name into the id the server stores. Throws when the server cannot be asked. */
export async function assignablePeople(org: string, spaceId: number): Promise<Assignable[]> {
  return (await peopleOf(org, spaceId)).flatMap(o => (o.userId ? [{ userId: o.userId, name: o.value }] : []));
}

/** Forgets the lists, for a sign-out or a change of workspace, and for tests. */
export const forgetAssignees = (): void => known.clear();

/**
 * The people a ticket of this space can be assigned to, "Unassigned" first. Hosted edition: the Owner, Admins and everyone who was given the
 * space (never people who may only look), from the server. Local edition: only the people linked to the space, directly or through a linked team, and the person using Lira (never people of other spaces).
 */
export function useAssignees(spaceId: number | undefined): AssigneeOption[] {
  const org = activeOrg();
  const hosted = isHosted() && org !== null;
  const { scope } = useScopePeople(`space:${spaceId ?? ''}`);
  const [people, setPeople] = useState<AssigneeOption[]>([]);
  useEffect(() => {
    if (!hosted || !org || spaceId === undefined) return;
    let current = true;
    void peopleOf(org, spaceId).then(list => { if (current) setPeople(list); }).catch(reportError('list the assignable people'));
    return () => { current = false; };
  }, [hosted, org, spaceId]);
  if (hosted) return [NONE, ...people];
  const me = loadProfile().name;
  const names = scope.assignable.map(p => p.name);
  const unique = [...new Set([...names, ...(me ? [me] : [])])].sort((a, b) => a.localeCompare(b));
  return [NONE, ...unique.map(fromName)];
}

export const LINK_PEOPLE_HINT = "Link people or teams on the space's People tab to assign them.";

/** The nudge to show under an assignee choice when nothing is linked to the space (local edition only; the hosted list comes from the server). */
export function useAssigneeHint(spaceId: number | undefined): string | null {
  const { scope } = useScopePeople(`space:${spaceId ?? ''}`);
  return !isHosted() && scope.assignable.length === 0 ? LINK_PEOPLE_HINT : null;
}
