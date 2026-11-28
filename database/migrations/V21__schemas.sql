-- Groups the tables by what they are about (ADR-0012). Moving a table keeps its rows, keys, indexes, sequences and grants.
-- The application role finds them through its search path, set here, so no query in the API changes.
--   identity  who people are, how they sign in, which organisations they belong to and what they may reach
--   work      spaces, tickets, files, boards, story boxes and the app's other saved things
--   calls     stand-ups and syncs, the Google connection they use, and reminders
--   audit     the append-only record of who did what
CREATE SCHEMA identity;
CREATE SCHEMA work;
CREATE SCHEMA calls;
CREATE SCHEMA audit;

ALTER TABLE organisations     SET SCHEMA identity;
ALTER TABLE users             SET SCHEMA identity;
ALTER TABLE memberships       SET SCHEMA identity;
ALTER TABLE sessions          SET SCHEMA identity;
ALTER TABLE login_attempts    SET SCHEMA identity;
ALTER TABLE email_tokens      SET SCHEMA identity;
ALTER TABLE user_two_step     SET SCHEMA identity;
ALTER TABLE two_step_recovery SET SCHEMA identity;
ALTER TABLE login_challenges  SET SCHEMA identity;
ALTER TABLE invitations       SET SCHEMA identity;
ALTER TABLE teams             SET SCHEMA identity;
ALTER TABLE team_members      SET SCHEMA identity;
ALTER TABLE grants            SET SCHEMA identity;
ALTER TABLE space_shares      SET SCHEMA identity;

ALTER TABLE spaces            SET SCHEMA work;
ALTER TABLE tickets           SET SCHEMA work;
ALTER TABLE attachments       SET SCHEMA work;
ALTER TABLE kv_entries        SET SCHEMA work;
ALTER TABLE objects           SET SCHEMA work;
ALTER TABLE story_votes       SET SCHEMA work;
ALTER TABLE story_rounds      SET SCHEMA work;

ALTER TABLE standup_calls      SET SCHEMA calls;
ALTER TABLE standup_invitees   SET SCHEMA calls;
ALTER TABLE google_connections SET SCHEMA calls;
ALTER TABLE reminder_prefs     SET SCHEMA calls;
ALTER TABLE reminders_sent     SET SCHEMA calls;

ALTER TABLE audit_log SET SCHEMA audit;

-- The view and procedure made before this step lived in public; database/views and database/procedures re-create them in place.
DROP VIEW IF EXISTS public.member_organisations;
DROP PROCEDURE IF EXISTS public.purge_expired(text, bigint);

-- Usage only: lira_app can reach the tables it was granted, and can create nothing in these schemas.
GRANT USAGE ON SCHEMA identity, work, calls, audit TO lira_app;
ALTER ROLE lira_app SET search_path = identity, work, calls, audit, public;
