-- Written (asynchronous) stand-up notes (ADR-0013): one row per person, scope and day, holding what they did, will do and what blocks them.
-- scope_type and scope_id are the ones a call uses (V12), so a note and a call for the same thing share one key; the name is read from the
-- scope itself. Plain text only. version gives optimistic concurrency (two windows of one person). user_id always comes from the session.
CREATE TABLE standup_entries (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  scope_type text NOT NULL CHECK (scope_type IN ('org','space','project','sprint')),
  scope_id   text NOT NULL DEFAULT '' CHECK (length(scope_id) <= 80),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        date NOT NULL,
  done       text NOT NULL DEFAULT '' CHECK (length(done) <= 2000),
  doing      text NOT NULL DEFAULT '' CHECK (length(doing) <= 2000),
  blockers   text NOT NULL DEFAULT '' CHECK (length(blockers) <= 2000),
  version    integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT standup_entry_scope_needs_id CHECK ((scope_type = 'org') = (scope_id = '')),
  CONSTRAINT standup_entry_not_empty CHECK (length(done) + length(doing) + length(blockers) > 0),
  UNIQUE (org_id, scope_type, scope_id, user_id, day)
);
CREATE INDEX standup_entries_scope_day ON standup_entries (org_id, scope_type, scope_id, day);

-- Made without a schema name, then moved, the way V21 and V25 did, so database/SCHEMA.md is built from it as for the other tables.
ALTER TABLE standup_entries SET SCHEMA calls;
GRANT SELECT, INSERT, UPDATE, DELETE ON standup_entries TO lira_app;
