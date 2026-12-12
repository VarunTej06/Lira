-- What Viva proposed and the person has not yet confirmed (ADR-0014): the checked changes of one message, kept so that what is confirmed is
-- exactly what runs. changes holds ticket titles the model wrote, so a row is short-lived (10 minutes to confirm, purged soon after) and
-- is only ever read by the person it belongs to. base_versions is { ticketKey: version } as read when the preview was made; confirm refuses
-- (status conflict) when a ticket has changed since. A status moves from pending to one of the others exactly once.
CREATE TABLE ai_previews (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  changes       jsonb NOT NULL,
  base_versions jsonb NOT NULL,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','applied','expired','cancelled','conflict')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL
);
CREATE INDEX ai_previews_owner ON ai_previews (org_id, user_id, status, expires_at);

-- Made without a schema name, then moved, the way V29 did, so database/SCHEMA.md is built from it as for the other tables.
ALTER TABLE ai_previews SET SCHEMA work;
GRANT SELECT, INSERT, UPDATE, DELETE ON ai_previews TO lira_app;
