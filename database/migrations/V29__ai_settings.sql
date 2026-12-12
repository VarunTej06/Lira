-- Viva on the server (ADR-0014). ai_settings is one row per organisation: Viva is off, and may not propose writes, until an Owner or Admin
-- turns it on. provider and model narrow the server's allow-list (AI_PROVIDERS); no key or address is ever stored. A missing row means "off".
-- monthly_token_budget null means the platform default (AI_DEFAULT_MONTHLY_TOKEN_BUDGET).
CREATE TABLE ai_settings (
  org_id               uuid PRIMARY KEY REFERENCES organisations(id) ON DELETE CASCADE,
  enabled              boolean NOT NULL DEFAULT false,
  writes_enabled       boolean NOT NULL DEFAULT false,
  provider             text CHECK (provider IN ('openai','anthropic','gemini')),
  model                text CHECK (length(model) BETWEEN 1 AND 64),
  monthly_token_budget integer CHECK (monthly_token_budget >= 0),
  updated_by           uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_settings_model_needs_provider CHECK (model IS NULL OR provider IS NOT NULL)
);

-- The tokens an organisation's Viva calls used in one month (month is its first day, in UTC): the cost guard adds to it after each call
-- and refuses once the month's total passes the budget.
CREATE TABLE ai_usage (
  org_id        uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  month         date NOT NULL CHECK (month = date_trunc('month', month)::date),
  input_tokens  bigint NOT NULL DEFAULT 0,
  output_tokens bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (org_id, month)
);

-- Made without a schema name, then moved, the way V21, V25 and V26 did, so database/SCHEMA.md is built from it as for the other tables.
ALTER TABLE ai_settings SET SCHEMA work;
ALTER TABLE ai_usage SET SCHEMA work;
GRANT SELECT, INSERT, UPDATE, DELETE ON ai_settings TO lira_app;
GRANT SELECT, INSERT, UPDATE ON ai_usage TO lira_app;
