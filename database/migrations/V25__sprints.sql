-- Sprints on the server (ADR-0015). One row per organisation, scope (one space, or "all" for every space) and sprint key: "YYYY-MM" for a
-- month, "YYYY-MM-DD" (the start day) for a custom sprint. The server stamps completed_at and completed_by when a sprint is closed; a request cannot.
-- A row exists for a sprint that was given a goal, a capacity, a retro, planned, defined (custom) or closed; deleted_at marks a deleted one.
-- space_ids (only for scope "all") names the spaces the sprint covers; empty means every space. ends_on, kind and name describe a custom sprint.
CREATE TABLE sprints (
  org_id       uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  scope        text NOT NULL CHECK (scope ~ '^(all|[1-9][0-9]{0,9})$'),
  key          text NOT NULL CHECK (key ~ '^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$'),
  goal         text CHECK (length(goal) <= 500),
  capacity     integer CHECK (capacity BETWEEN 0 AND 100000),
  space_ids    integer[] CHECK (cardinality(space_ids) <= 200),
  retro        jsonb CHECK (pg_column_size(retro) <= 65536),
  planned      boolean NOT NULL DEFAULT false,
  ends_on      date,
  kind         text CHECK (kind IN ('weekly','biweekly','days')),
  name         text CHECK (length(name) <= 80),
  completed_at timestamptz,
  completed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  deleted_at   timestamptz,
  version      integer NOT NULL DEFAULT 1,
  updated_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, scope, key),
  CHECK (space_ids IS NULL OR scope = 'all')
);

-- Made without a schema name, then moved, the way V21 did, so database/SCHEMA.md is built from it as for the other tables.
ALTER TABLE sprints SET SCHEMA work;
GRANT SELECT, INSERT, UPDATE, DELETE ON sprints TO lira_app;

-- Copies the four shared settings values that held sprints until now. A value that is not the JSON it should be, or an entry that does
-- not fit the table, is skipped and the rest are still copied; the settings rows stay where they are.
DO $$
DECLARE
  r record; e record; item record;
  sc text; k text; goal_v text; cap_v integer; ids_v integer[]; retro_v jsonb; done_v timestamptz;
BEGIN
  FOR r IN SELECT org_id, key AS kv_key, value FROM work.kv_entries
            WHERE owner_id IS NULL AND key IN ('lira_sprint_meta', 'lira_planned_sprints', 'lira_deleted_sprints', 'lira_sprint_defs')
            ORDER BY CASE key WHEN 'lira_sprint_meta' THEN 1 WHEN 'lira_planned_sprints' THEN 2 WHEN 'lira_sprint_defs' THEN 3 ELSE 4 END LOOP
    BEGIN
      IF r.kv_key = 'lira_sprint_meta' AND jsonb_typeof(r.value::jsonb) = 'object' THEN
        FOR e IN SELECT j.key AS entry_key, j.value AS entry FROM jsonb_each(r.value::jsonb) j LOOP
          BEGIN
            sc := split_part(e.entry_key, ':', 1);
            k := substr(e.entry_key, length(sc) + 2);
            CONTINUE WHEN jsonb_typeof(e.entry) <> 'object' OR sc !~ '^(all|[1-9][0-9]{0,9})$' OR k !~ '^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$';
            goal_v := CASE WHEN jsonb_typeof(e.entry->'goal') = 'string' THEN left(e.entry->>'goal', 500) END;
            cap_v := CASE WHEN jsonb_typeof(e.entry->'capacity') = 'number' AND (e.entry->>'capacity')::numeric BETWEEN 0 AND 100000
                          THEN floor((e.entry->>'capacity')::numeric)::integer END;
            retro_v := CASE WHEN jsonb_typeof(e.entry->'retro') = 'object' AND pg_column_size(e.entry->'retro') <= 65536 THEN e.entry->'retro' END;
            ids_v := NULL;
            IF sc = 'all' AND jsonb_typeof(e.entry->'spaceIds') = 'array' THEN
              SELECT array_agg(x::integer) INTO ids_v FROM jsonb_array_elements_text(e.entry->'spaceIds') x WHERE x ~ '^[1-9][0-9]{0,8}$';
              IF cardinality(ids_v) > 200 THEN ids_v := NULL; END IF;
            END IF;
            done_v := NULL;
            BEGIN
              IF jsonb_typeof(e.entry->'completedAt') = 'string' THEN done_v := (e.entry->>'completedAt')::timestamptz; END IF;
            EXCEPTION WHEN OTHERS THEN done_v := NULL;
            END;
            CONTINUE WHEN goal_v IS NULL AND cap_v IS NULL AND retro_v IS NULL AND ids_v IS NULL AND done_v IS NULL;
            INSERT INTO work.sprints (org_id, scope, key, goal, capacity, space_ids, retro, completed_at)
              VALUES (r.org_id, sc, k, goal_v, cap_v, ids_v, retro_v, done_v)
              ON CONFLICT (org_id, scope, key) DO UPDATE SET goal = EXCLUDED.goal, capacity = EXCLUDED.capacity, space_ids = EXCLUDED.space_ids,
                retro = EXCLUDED.retro, completed_at = EXCLUDED.completed_at;
          EXCEPTION WHEN OTHERS THEN NULL;
          END;
        END LOOP;
      ELSIF r.kv_key IN ('lira_planned_sprints', 'lira_deleted_sprints') AND jsonb_typeof(r.value::jsonb) = 'array' THEN
        FOR item IN SELECT jsonb_array_elements_text(r.value::jsonb) AS sprint_key LOOP
          CONTINUE WHEN item.sprint_key !~ '^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$';
          IF r.kv_key = 'lira_planned_sprints' THEN
            INSERT INTO work.sprints (org_id, scope, key, planned) VALUES (r.org_id, 'all', item.sprint_key, true)
              ON CONFLICT (org_id, scope, key) DO UPDATE SET planned = true;
          ELSE
            INSERT INTO work.sprints (org_id, scope, key, deleted_at) VALUES (r.org_id, 'all', item.sprint_key, now())
              ON CONFLICT (org_id, scope, key) DO UPDATE SET deleted_at = now();
            UPDATE work.sprints SET deleted_at = now() WHERE org_id = r.org_id AND key = item.sprint_key;
          END IF;
        END LOOP;
      ELSIF r.kv_key = 'lira_sprint_defs' AND jsonb_typeof(r.value::jsonb) = 'object' THEN
        FOR e IN SELECT j.key AS entry_key, j.value AS entry FROM jsonb_each(r.value::jsonb) j LOOP
          BEGIN
            CONTINUE WHEN jsonb_typeof(e.entry) <> 'object' OR e.entry_key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
              OR COALESCE(e.entry->>'kind', '') NOT IN ('weekly', 'biweekly', 'days') OR jsonb_typeof(e.entry->'end') <> 'string';
            INSERT INTO work.sprints (org_id, scope, key, ends_on, kind, name)
              VALUES (r.org_id, 'all', e.entry_key, (e.entry->>'end')::date, e.entry->>'kind',
                      CASE WHEN jsonb_typeof(e.entry->'name') = 'string' THEN left(e.entry->>'name', 80) END)
              ON CONFLICT (org_id, scope, key) DO UPDATE SET ends_on = EXCLUDED.ends_on, kind = EXCLUDED.kind, name = EXCLUDED.name;
          EXCEPTION WHEN OTHERS THEN NULL;
          END;
        END LOOP;
      END IF;
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END LOOP;
END
$$;
