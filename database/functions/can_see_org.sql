-- Whether the current request may see the rows of an organisation: the rule every row-level security policy uses (policies/).
-- The API names the organisation of each request (lira.org_id with lira.scope = 'org'), or says the request is one of the few that work
-- across organisations on purpose (lira.scope = 'all': signing in, accepting an invitation, the reminder and clean-up jobs). With neither,
-- nothing is visible, so a query the API forgot to scope fails closed instead of leaking. Both settings live only for one transaction.
CREATE OR REPLACE FUNCTION identity.can_see_org(org uuid) RETURNS boolean
LANGUAGE sql STABLE PARALLEL SAFE
AS $$
  SELECT coalesce(current_setting('lira.scope', true) = 'all'
      OR (current_setting('lira.scope', true) = 'org' AND org = nullif(current_setting('lira.org_id', true), '')::uuid), false)
$$;

REVOKE ALL ON FUNCTION identity.can_see_org(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION identity.can_see_org(uuid) TO lira_app;
