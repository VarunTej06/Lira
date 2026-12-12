-- A sensitive action (delete a space, change a role, remove a member) goes through only when the person signed in, or proved it is
-- them again (POST /api/me/reauth), within REAUTH_MINUTES. This is when they last proved it on this session; null until they do.
-- The migration runner's search path reaches the table, so it is named without a schema, as V22 to V27 do.
ALTER TABLE sessions ADD COLUMN reauth_at timestamptz;
