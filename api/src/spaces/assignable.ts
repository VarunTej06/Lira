import type { Queryable } from '../db/db.service';

/**
 * Whether the member `m` (a memberships row) who is the user `u` may be given tickets of a space: the Owner and Admins, and everyone who was
 * given the space directly or through a team, except Viewers. `space` is a SQL expression that gives the space id as text. It is written by
 * the code that calls this, never taken from a request. The one home of the rule: the list, the ticket check and the reminders all use it.
 */
export const assignableMember = (space: string): string => `m.role <> 'viewer' AND (m.role IN ('owner', 'admin') OR EXISTS (
  SELECT 1 FROM grants g WHERE g.org_id = m.org_id AND g.object_kind = 'space' AND g.object_id = ${space}
    AND ((g.subject_type = 'user' AND g.subject_id = u.id) OR (g.subject_type = 'team' AND g.subject_id IN (SELECT team_id FROM team_members WHERE user_id = u.id)))))`;

/** The people a ticket of this space may be given to, by name. */
export async function assignablePeople(at: Queryable, orgId: string, spaceId: number): Promise<{ userId: string; name: string }[]> {
  const r = await at.query<{ id: string; name: string }>(
    `SELECT u.id, u.name FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = $1 AND ${assignableMember('$2::text')} ORDER BY u.name`, [orgId, String(spaceId)]);
  return r.rows.map(x => ({ userId: x.id, name: x.name }));
}

/** True when this person may be given tickets of this space; one statement, so it can run inside the ticket's transaction. */
export async function isAssignable(at: Queryable, orgId: string, spaceId: number, userId: string): Promise<boolean> {
  const r = await at.query(
    `SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = $1 AND u.id = $3::uuid AND ${assignableMember('$2::text')}`, [orgId, String(spaceId), userId]);
  return r.rowCount === 1;
}
