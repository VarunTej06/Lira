-- The workspaces each person belongs to, with their role: the list shown after signing in (api/src/auth/auth.service.ts).
-- hide_sprints: a person who was only invited to spaces, none of which shares its sprints with them, does not see the Sprints pages.
-- security_invoker: the view reads with the caller's own rights, so it never shows more than lira_app could read from the tables itself.
-- A column may be added at the end; renaming or removing one needs DROP VIEW first, done in a migration.
CREATE OR REPLACE VIEW identity.member_organisations WITH (security_invoker = true) AS
SELECT m.user_id,
       o.id AS org_id,
       o.name,
       m.role,
       m.created_at,
       (m.role NOT IN ('owner', 'admin')
         AND EXISTS (SELECT 1 FROM space_shares s WHERE s.org_id = m.org_id AND s.user_id = m.user_id)
         AND NOT EXISTS (SELECT 1 FROM space_shares s WHERE s.org_id = m.org_id AND s.user_id = m.user_id AND s.sprints)) AS hide_sprints
  FROM memberships m
  JOIN organisations o ON o.id = m.org_id;

GRANT SELECT ON identity.member_organisations TO lira_app;
