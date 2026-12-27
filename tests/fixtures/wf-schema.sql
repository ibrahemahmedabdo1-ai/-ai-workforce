-- Minimal copy of the production table shapes used by task creation (verified against Neon on 2026-12-09).
CREATE TABLE IF NOT EXISTS wf_companies(id text PRIMARY KEY, name text);
CREATE TABLE IF NOT EXISTS wf_agents(id text PRIMARY KEY, company_id text REFERENCES wf_companies(id), project_id text);
CREATE TABLE IF NOT EXISTS wf_tasks(id text PRIMARY KEY, company_id text NOT NULL REFERENCES wf_companies(id), agent_id text REFERENCES wf_agents(id), title text NOT NULL, description text NOT NULL DEFAULT '', priority text NOT NULL DEFAULT 'normal', status text NOT NULL DEFAULT 'queued', due_at timestamptz, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), project_id text);
CREATE TABLE IF NOT EXISTS wf_audit_events(id bigserial PRIMARY KEY, company_id text NOT NULL REFERENCES wf_companies(id), actor_id uuid NOT NULL, actor_type text NOT NULL, event_type text NOT NULL, resource_type text NOT NULL, resource_id text, details jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
INSERT INTO wf_companies VALUES('otpprovider','OTPProvider'),('code-empire','Code Empire') ON CONFLICT DO NOTHING;
INSERT INTO wf_agents VALUES('e1','otpprovider','p1') ON CONFLICT DO NOTHING;

-- Mirror of the production Sara DB table used by the Sara / Dalia / group-chat handlers (verified against the live schema).
CREATE TABLE IF NOT EXISTS sara_messages (
  id bigserial PRIMARY KEY,
  owner_id text NOT NULL,
  role text NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sara_messages_role_check CHECK (role = ANY (ARRAY['user'::text, 'assistant'::text]))
);
CREATE INDEX IF NOT EXISTS sara_messages_owner_created_idx ON sara_messages (owner_id, created_at DESC);
