-- What a confirmed Viva preview changed, kept for one day so the person can undo it (ADR-0014). before holds the full rows (columns and document)
-- of the tickets it edited, created the tickets it made, after_versions is { ticketId: version } right after it was applied, for both. Undo refuses
-- when any of those tickets has changed since. It holds ticket text, so a row is purged an hour after it expires, and it is read only by the person
-- who confirmed. There is no foreign key to ai_previews: those rows are purged long before these. undone_at is set exactly once.
CREATE TABLE ai_undo (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id         uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preview_id     uuid NOT NULL,
  before         jsonb NOT NULL,
  created        jsonb NOT NULL,
  after_versions jsonb NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL,
  undone_at      timestamptz
);
CREATE INDEX ai_undo_owner ON ai_undo (org_id, user_id, expires_at);

-- Made without a schema name, then moved, the way V30 did, so database/SCHEMA.md is built from it as for the other tables.
ALTER TABLE ai_undo SET SCHEMA work;
GRANT SELECT, INSERT, UPDATE, DELETE ON ai_undo TO lira_app;
