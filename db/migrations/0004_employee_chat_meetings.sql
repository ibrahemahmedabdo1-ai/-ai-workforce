CREATE TABLE IF NOT EXISTS wf_team_seed_markers (company_id text PRIMARY KEY REFERENCES wf_companies(id) ON DELETE CASCADE, seeded_at timestamptz NOT NULL DEFAULT now());
-- Persistent one-to-one employee conversations and team meetings.
CREATE TABLE IF NOT EXISTS wf_agent_messages (
  id bigserial PRIMARY KEY,
  company_id text NOT NULL REFERENCES wf_companies(id) ON DELETE CASCADE,
  agent_id text NOT NULL,
  sender_type text NOT NULL CHECK(sender_type IN ('user','assistant')),
  content text NOT NULL CHECK(length(content) BETWEEN 1 AND 12000),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(company_id,agent_id) REFERENCES wf_agents(company_id,id)
);
CREATE INDEX IF NOT EXISTS wf_agent_messages_thread_idx ON wf_agent_messages(company_id,agent_id,created_at DESC);

CREATE TABLE IF NOT EXISTS wf_meetings (
  id text PRIMARY KEY,
  company_id text NOT NULL REFERENCES wf_companies(id) ON DELETE CASCADE,
  title text NOT NULL,
  agenda text NOT NULL DEFAULT '',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  participant_agent_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','in_progress','completed','cancelled')),
  summary text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES wf_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wf_meetings_company_date_idx ON wf_meetings(company_id,starts_at);
