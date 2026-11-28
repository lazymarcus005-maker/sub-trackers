-- 0001_initial_schema.sql — SubTrackers P0 MVP Schema (PostgreSQL 16)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  email_normalized TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 120),
  email_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Workspaces (P0: 1 private workspace per user; P1-ready for shared memberships)
CREATE TABLE workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Personal',
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'th')),
  reporting_currency CHAR(3) NOT NULL DEFAULT 'THB',
  timezone TEXT NOT NULL DEFAULT 'Asia/Bangkok',
  theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('light', 'dark', 'system')),
  onboarding_completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Rotating Refresh Tokens (RFC 9700 reuse detection via family_id)
CREATE TABLE refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  family_id UUID NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  replaced_by_token_id UUID REFERENCES refresh_tokens(id) ON DELETE SET NULL,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_refresh_tokens_family ON refresh_tokens(family_id);
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id, revoked_at);

-- 4. Single-Use Auth Tokens (Email verification & Password reset — SHA-256 hashed)
CREATE TABLE auth_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('email_verify', 'password_reset')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_auth_tokens_user_purpose ON auth_tokens(user_id, purpose, used_at);

-- 5. Notification Preferences (per workspace)
CREATE TABLE notification_preferences (
  workspace_id UUID PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  reminders_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  default_offsets_days INTEGER[] NOT NULL DEFAULT ARRAY[3, 0],
  reminder_local_time TIME NOT NULL DEFAULT TIME '09:00:00',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (array_length(default_offsets_days, 1) IS NULL OR array_length(default_offsets_days, 1) <= 5)
);

-- 6. Categories (8 built-ins seeded on workspace creation; archive preserves history)
CREATE TABLE categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  slug TEXT,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  icon TEXT NOT NULL DEFAULT 'tag',
  color TEXT NOT NULL DEFAULT '#168575',
  is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name)
);
CREATE INDEX idx_categories_workspace_active ON categories(workspace_id, archived_at);

-- 7. Payment Methods (Nickname / Type / Optional Last4 ONLY — strictly no PAN/CVV)
CREATE TABLE payment_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  nickname TEXT NOT NULL CHECK (char_length(trim(nickname)) BETWEEN 1 AND 80),
  method_type TEXT NOT NULL CHECK (method_type IN ('credit_card', 'debit_card', 'bank_transfer', 'ewallet', 'cash', 'other')),
  last4 CHAR(4) CHECK (last4 IS NULL OR last4 ~ '^[0-9]{4}$'),
  archived_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_payment_methods_workspace_active ON payment_methods(workspace_id, archived_at);

-- 8. Recurring Definitions (Obligation — optimistic lock via version)
CREATE TABLE recurring_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  type TEXT NOT NULL CHECK (type IN (
    'subscription', 'fixed_recurring', 'variable_recurring',
    'installment', 'annual_contract', 'usage_based', 'trial'
  )),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'cancelled', 'archived')),
  currency CHAR(3) NOT NULL,
  amount_mode TEXT NOT NULL DEFAULT 'fixed' CHECK (amount_mode IN ('fixed', 'estimated', 'unknown')),
  expected_amount_minor BIGINT CHECK (
    (amount_mode = 'unknown' AND expected_amount_minor IS NULL) OR
    (amount_mode IN ('fixed', 'estimated') AND expected_amount_minor IS NOT NULL AND expected_amount_minor >= 0)
  ),
  cadence_unit TEXT NOT NULL CHECK (cadence_unit IN ('daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'custom')),
  custom_interval_value INTEGER CHECK (
    (cadence_unit = 'custom' AND custom_interval_value IS NOT NULL AND custom_interval_value >= 1 AND custom_interval_value <= 365) OR
    (cadence_unit <> 'custom' AND custom_interval_value IS NULL)
  ),
  custom_interval_unit TEXT CHECK (
    (cadence_unit = 'custom' AND custom_interval_unit IN ('day', 'week', 'month', 'year')) OR
    (cadence_unit <> 'custom' AND custom_interval_unit IS NULL)
  ),
  first_due_date DATE NOT NULL,
  schedule_origin_date DATE NOT NULL,
  anchor_day SMALLINT NOT NULL CHECK (anchor_day BETWEEN 1 AND 31),
  anchor_is_month_end BOOLEAN NOT NULL DEFAULT FALSE,
  installment_count INTEGER CHECK (
    (type = 'installment' AND installment_count IS NOT NULL AND installment_count >= 1 AND installment_count <= 600) OR
    (type <> 'installment' AND installment_count IS NULL)
  ),
  contract_end_date DATE CHECK (contract_end_date IS NULL OR contract_end_date >= first_due_date),
  paused_from_date DATE,
  cancelled_from_date DATE,
  category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  payment_method_id UUID REFERENCES payment_methods(id) ON DELETE SET NULL,
  reminder_offsets_days INTEGER[],
  icon_key TEXT,
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  source_type TEXT NOT NULL DEFAULT 'manual' CHECK (source_type IN ('manual')),
  source_ref TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_recurring_defs_workspace_status ON recurring_definitions(workspace_id, status);
CREATE INDEX idx_recurring_defs_workspace_cat ON recurring_definitions(workspace_id, category_id);
CREATE INDEX idx_recurring_defs_workspace_pm ON recurring_definitions(workspace_id, payment_method_id);

-- 9. Payment Occurrences (Expected due items; unique per definition + civil due date)
CREATE TABLE payment_occurrences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  definition_id UUID NOT NULL REFERENCES recurring_definitions(id) ON DELETE CASCADE,
  sequence_number INTEGER CHECK (sequence_number IS NULL OR sequence_number >= 1),
  due_date DATE NOT NULL,
  currency CHAR(3) NOT NULL,
  expected_amount_minor BIGINT CHECK (expected_amount_minor IS NULL OR expected_amount_minor >= 0),
  skipped_at TIMESTAMPTZ,
  settled_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (definition_id, due_date)
);
CREATE INDEX idx_occurrences_workspace_due ON payment_occurrences(workspace_id, due_date);
CREATE INDEX idx_occurrences_definition_due ON payment_occurrences(definition_id, due_date);

-- 10. Payment Transactions (Append-only ledger; reversals link via reversed_transaction_id)
CREATE TABLE payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  occurrence_id UUID NOT NULL REFERENCES payment_occurrences(id) ON DELETE RESTRICT,
  definition_id UUID NOT NULL REFERENCES recurring_definitions(id) ON DELETE RESTRICT,
  entry_kind TEXT NOT NULL CHECK (entry_kind IN ('payment', 'reversal', 'replacement')),
  reversed_transaction_id UUID UNIQUE REFERENCES payment_transactions(id) ON DELETE RESTRICT,
  client_mutation_id UUID,
  paid_date DATE NOT NULL,
  currency CHAR(3) NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  signed_amount_minor BIGINT NOT NULL CHECK (
    (entry_kind IN ('payment', 'replacement') AND signed_amount_minor = amount_minor) OR
    (entry_kind = 'reversal' AND signed_amount_minor = -amount_minor)
  ),
  reporting_currency CHAR(3) NOT NULL,
  reporting_fx_rate NUMERIC(20, 10),
  reporting_fx_date DATE,
  reporting_fx_source TEXT,
  reporting_amount_minor BIGINT,
  signed_reporting_amount_minor BIGINT,
  payment_method_id UUID REFERENCES payment_methods(id) ON DELETE SET NULL,
  note TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, client_mutation_id)
);
CREATE INDEX idx_transactions_workspace_paid_date ON payment_transactions(workspace_id, paid_date DESC);
CREATE INDEX idx_transactions_occurrence ON payment_transactions(occurrence_id, created_at);
CREATE INDEX idx_transactions_definition ON payment_transactions(definition_id, paid_date DESC);

-- 11. FX Rates (Global or workspace-specific dated quotes)
CREATE TABLE fx_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  base_currency CHAR(3) NOT NULL,
  quote_currency CHAR(3) NOT NULL,
  rate_decimal NUMERIC(20, 10) NOT NULL CHECK (rate_decimal > 0),
  rate_date DATE NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (base_currency <> quote_currency)
);
CREATE UNIQUE INDEX idx_fx_rates_unique_scope
  ON fx_rates (COALESCE(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid), base_currency, quote_currency, rate_date, source);
CREATE INDEX idx_fx_rates_lookup ON fx_rates(base_currency, quote_currency, rate_date DESC);

-- 12. Idempotency Keys (Deduplicates retried mutations atomically)
CREATE TABLE idempotency_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  route TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'completed')),
  response_status INTEGER,
  response_body JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '7 days'),
  UNIQUE (workspace_id, actor_id, route, idempotency_key)
);
CREATE INDEX idx_idempotency_expires ON idempotency_keys(expires_at);

-- 13. Audit Events (Immutable security & financial audit trail)
CREATE TABLE audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_events_workspace_created ON audit_events(workspace_id, created_at DESC);

-- Runtime role is deliberately not the table owner and has no BYPASSRLS.
DO $$
DECLARE table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'workspaces', 'refresh_tokens', 'notification_preferences', 'categories',
    'payment_methods', 'recurring_definitions', 'payment_occurrences',
    'payment_transactions', 'fx_rates', 'idempotency_keys', 'audit_events'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('DROP POLICY IF EXISTS workspace_isolation ON %I', table_name);
    IF table_name = 'workspaces' THEN
      EXECUTE format('CREATE POLICY workspace_isolation ON %I USING (id = nullif(current_setting(''app.workspace_id'', true), '''')::uuid OR owner_user_id = nullif(current_setting(''app.user_id'', true), '''')::uuid) WITH CHECK (id = nullif(current_setting(''app.workspace_id'', true), '''')::uuid)', table_name);
    ELSIF table_name = 'refresh_tokens' THEN
      EXECUTE format('CREATE POLICY workspace_isolation ON %I USING (workspace_id = nullif(current_setting(''app.workspace_id'', true), '''')::uuid OR token_hash = current_setting(''app.refresh_token_hash'', true)) WITH CHECK (workspace_id = nullif(current_setting(''app.workspace_id'', true), '''')::uuid)', table_name);
    ELSIF table_name = 'fx_rates' THEN
      EXECUTE format('CREATE POLICY workspace_isolation ON %I USING (workspace_id IS NULL OR workspace_id = nullif(current_setting(''app.workspace_id'', true), '''')::uuid) WITH CHECK (workspace_id = nullif(current_setting(''app.workspace_id'', true), '''')::uuid)', table_name);
    ELSE
      EXECUTE format('CREATE POLICY workspace_isolation ON %I USING (workspace_id = nullif(current_setting(''app.workspace_id'', true), '''')::uuid) WITH CHECK (workspace_id = nullif(current_setting(''app.workspace_id'', true), '''')::uuid)', table_name);
    END IF;
  END LOOP;
END $$;

-- The docker bootstrap creates the non-superuser role; deployments must provision it likewise.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'subtrackers_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO subtrackers_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO subtrackers_app;
  END IF;
END $$;
