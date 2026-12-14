-- Row-level security: every table that belongs to an organisation shows lira_app only the rows of the organisation the request is for
-- (functions/can_see_org.sql). It is a second wall behind the API's own `WHERE org_id = $1` on every query: a query that forgets it
-- still cannot read or write another organisation's rows. The admin who owns the tables is not limited, so migrations still work.
-- A new table with an org_id gets its lines here in the same change; database.units.test.ts fails when one is missing.

ALTER TABLE identity.memberships ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON identity.memberships;
CREATE POLICY tenant ON identity.memberships USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE identity.teams ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON identity.teams;
CREATE POLICY tenant ON identity.teams USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE identity.grants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON identity.grants;
CREATE POLICY tenant ON identity.grants USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE identity.invitations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON identity.invitations;
CREATE POLICY tenant ON identity.invitations USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE identity.space_shares ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON identity.space_shares;
CREATE POLICY tenant ON identity.space_shares USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE work.spaces ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON work.spaces;
CREATE POLICY tenant ON work.spaces USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE work.tickets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON work.tickets;
CREATE POLICY tenant ON work.tickets USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE work.attachments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON work.attachments;
CREATE POLICY tenant ON work.attachments USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE work.kv_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON work.kv_entries;
CREATE POLICY tenant ON work.kv_entries USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE work.objects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON work.objects;
CREATE POLICY tenant ON work.objects USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE work.story_votes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON work.story_votes;
CREATE POLICY tenant ON work.story_votes USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE work.story_rounds ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON work.story_rounds;
CREATE POLICY tenant ON work.story_rounds USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE calls.standup_calls ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON calls.standup_calls;
CREATE POLICY tenant ON calls.standup_calls USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE calls.google_connections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON calls.google_connections;
CREATE POLICY tenant ON calls.google_connections USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

-- The audit log also keeps events that belong to no organisation (signing in, two-step changes): they may be written from any request,
-- and read only by the jobs and requests that work across organisations.
ALTER TABLE audit.audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON audit.audit_log;
CREATE POLICY tenant ON audit.audit_log USING (identity.can_see_org(org_id)) WITH CHECK (org_id IS NULL OR identity.can_see_org(org_id));

-- Two tables belong to an organisation only through their parent: a team's members, and the people and teams invited to a call. A row
-- is visible, and may be written, only when its team or call is: the parent's own policy then decides, so the rule lives in one place.
ALTER TABLE identity.team_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON identity.team_members;
CREATE POLICY tenant ON identity.team_members USING (EXISTS (SELECT 1 FROM identity.teams t WHERE t.id = team_id)) WITH CHECK (EXISTS (SELECT 1 FROM identity.teams t WHERE t.id = team_id));

ALTER TABLE calls.standup_invitees ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON calls.standup_invitees;
CREATE POLICY tenant ON calls.standup_invitees USING (EXISTS (SELECT 1 FROM calls.standup_calls c WHERE c.id = call_id)) WITH CHECK (EXISTS (SELECT 1 FROM calls.standup_calls c WHERE c.id = call_id));

ALTER TABLE work.sprints ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON work.sprints;
CREATE POLICY tenant ON work.sprints USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE calls.standup_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON calls.standup_entries;
CREATE POLICY tenant ON calls.standup_entries USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE work.ai_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON work.ai_settings;
CREATE POLICY tenant ON work.ai_settings USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE work.ai_usage ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON work.ai_usage;
CREATE POLICY tenant ON work.ai_usage USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE work.ai_previews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON work.ai_previews;
CREATE POLICY tenant ON work.ai_previews USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));

ALTER TABLE work.ai_undo ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON work.ai_undo;
CREATE POLICY tenant ON work.ai_undo USING (identity.can_see_org(org_id)) WITH CHECK (identity.can_see_org(org_id));
