-- Sessions get shorter-lived tokens and a list a person can read (ADR-0009). The table is moved to the identity schema by V21; the
-- migration runner's search path reaches it, so it is named without a schema, as V22 to V26 do.
--   previous_token_hash  the token the session had before its last replacement; it still works for a few seconds (rotated_at), so requests
--                        already in flight, and an event stream reconnecting, are not refused. Only a hash, like token_hash.
--   rotated_at           when the token was last replaced. Existing sessions start now, so they are replaced after the usual interval.
--   user_agent, ip_hint  what the person's list of sessions shows ("Chrome on Windows", an address with its last part removed). Never the full address.
ALTER TABLE sessions
  ADD COLUMN previous_token_hash text,
  ADD COLUMN rotated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN user_agent text CHECK (length(user_agent) <= 200),
  ADD COLUMN ip_hint text CHECK (length(ip_hint) <= 45);

-- The person's sessions newest-used first (the list, and which to end past the limit per person).
CREATE INDEX sessions_user_seen ON sessions (user_id, last_seen_at);
-- A request carrying the token from before the last replacement finds its session through this.
CREATE INDEX sessions_previous_token ON sessions (previous_token_hash) WHERE previous_token_hash IS NOT NULL;
