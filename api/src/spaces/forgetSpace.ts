import type { Queryable } from '../db/db.service';

/**
 * Everything that names a deleted space by number or text instead of a foreign key, which the database cascade cannot reach. It runs in the
 * delete's transaction, so a refused delete leaves all of it in place. A sprint that named only this space goes too: an empty list would
 * read as every space. Stand-up calls and notes of the space (or of a sprint pinned to it) go with it, and so does the space from each
 * person's hidden and archived lists and their remembered space.
 */
export async function forgetSpace(tx: Queryable, orgId: string, id: number): Promise<void> {
  const text = String(id);
  const pinned = `:${text}$`; // a sprint pinned to a space is named "sprint:KEY:SPACE"
  await tx.query('DELETE FROM sprints WHERE org_id = $1 AND scope = $2', [orgId, text]);
  await tx.query('UPDATE sprints SET space_ids = array_remove(space_ids, $2::int), version = version + 1, updated_at = now() WHERE org_id = $1 AND $2::int = ANY(space_ids)', [orgId, id]);
  await tx.query('DELETE FROM sprints WHERE org_id = $1 AND cardinality(space_ids) = 0', [orgId]);
  await tx.query("DELETE FROM grants WHERE org_id = $1 AND object_kind = 'space' AND object_id = $2", [orgId, text]);
  await tx.query("DELETE FROM standup_calls WHERE org_id = $1 AND ((scope_type = 'space' AND scope_id = $2) OR (scope_type = 'sprint' AND scope_id ~ $3))", [orgId, text, pinned]);
  await tx.query("DELETE FROM standup_entries WHERE org_id = $1 AND ((scope_type = 'space' AND scope_id = $2) OR (scope_type = 'sprint' AND scope_id ~ $3))", [orgId, text, pinned]);
  // Only a value that is a plain list of numbers is rewritten; anything else is not ours to touch.
  await tx.query(
    `UPDATE kv_entries SET value = COALESCE((SELECT jsonb_agg(e) FROM jsonb_array_elements(value::jsonb) e WHERE e <> to_jsonb($3::int)), '[]'::jsonb)::text, updated_at = now()
      WHERE org_id = $1 AND key = ANY($2) AND value ~ '^[[][0-9, ]*[]]$'`, [orgId, ['lira_hidden_spaces', 'lira_archived_spaces'], id]);
  await tx.query("DELETE FROM kv_entries WHERE org_id = $1 AND key = 'lira_active_space_id' AND value = $2", [orgId, text]);
}
