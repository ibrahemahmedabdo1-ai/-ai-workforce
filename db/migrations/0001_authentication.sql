-- Additive authentication schema for AI Workforce only.
-- Apply manually to the dedicated ai-workforce-core Neon database.
-- Never run against OTPProvider production.
CREATE TABLE IF NOT EXISTS wf_users (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('owner','admin','operator','support','viewer')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS wf_single_owner_idx ON wf_users ((role)) WHERE role='owner';
CREATE TABLE IF NOT EXISTS wf_sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES wf_users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wf_sessions_user_idx ON wf_sessions(user_id);
CREATE INDEX IF NOT EXISTS wf_sessions_expiry_idx ON wf_sessions(expires_at);
