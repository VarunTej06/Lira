-- Clears what has expired from one table, and says how many rows went. The API's clean-up job (api/src/maintenance) calls it once an
-- hour for each table in turn, so a failure in one table leaves the others to run. It runs with the caller's own rights (lira_app),
-- which allow deleting from exactly these tables; an unknown name is an error, never a guess.
CREATE OR REPLACE PROCEDURE public.purge_expired(what text, INOUT removed bigint DEFAULT NULL)
LANGUAGE plpgsql
SET search_path = identity, calls, work, pg_temp  -- fixed, so a caller's search path can never point it at other tables
AS $$
BEGIN
  CASE what
    WHEN 'sessions'       THEN DELETE FROM sessions       WHERE expires_at < now() - interval '1 day';   -- refused when expired; kept a day for support
    WHEN 'login_attempts' THEN DELETE FROM login_attempts WHERE at < now() - interval '1 day';           -- the lock looks back minutes, not days
    WHEN 'email_tokens'   THEN DELETE FROM email_tokens   WHERE expires_at < now() - interval '2 days';
    WHEN 'reminders_sent' THEN DELETE FROM reminders_sent WHERE sent_at < now() - interval '3 days';     -- only needed to avoid sending twice
    WHEN 'invitations'    THEN DELETE FROM invitations    WHERE expires_at < now() - interval '30 days' AND accepted_at IS NULL;
    WHEN 'standup_entries' THEN DELETE FROM standup_entries WHERE day < (now() AT TIME ZONE 'UTC')::date - 180;  -- written stand-up notes are kept 180 days (ADR-0013)
    WHEN 'ai_previews'    THEN DELETE FROM ai_previews    WHERE expires_at < now() - interval '1 hour';       -- holds ticket text the model wrote; an hour past expiry is enough to answer "expired"
    WHEN 'ai_undo'        THEN DELETE FROM ai_undo        WHERE expires_at < now() - interval '1 hour';       -- holds full ticket rows for the undo window; an hour past expiry is enough to answer "expired"
    ELSE RAISE EXCEPTION 'purge_expired: % is not a table it clears', what;
  END CASE;
  GET DIAGNOSTICS removed = ROW_COUNT;
END
$$;

REVOKE ALL ON PROCEDURE public.purge_expired(text, bigint) FROM PUBLIC;
GRANT EXECUTE ON PROCEDURE public.purge_expired(text, bigint) TO lira_app;
