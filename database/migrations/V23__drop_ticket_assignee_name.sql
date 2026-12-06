-- The typed assignee name (V22 kept it only where no single member had that name) is gone: an assignee is a person (assignee_id).
-- So the name is not lost, each leftover becomes an entry in the ticket's own activity before the column is dropped.
UPDATE tickets SET doc = jsonb_set(doc, '{activity}', COALESCE(doc->'activity', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
    'id', 'assignee-name-' || id, 'type', 'field_change', 'author', 'Lira', 'authorInitials', 'L',
    'description', 'Assignee cleared: no single member has this name', 'oldValue', assignee,
    'createdAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))))
 WHERE assignee IS NOT NULL;

ALTER TABLE tickets DROP COLUMN assignee;
