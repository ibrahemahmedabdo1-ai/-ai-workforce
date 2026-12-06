-- Core employee operations schema for AI Workforce.
-- Apply ONLY to the dedicated ai-workforce-core Neon database.
-- This is additive and never targets OTPProvider production.
CREATE TABLE IF NOT EXISTS wf_companies (
  id text PRIMARY KEY,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_by uuid NOT NULL REFERENCES wf_users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wf_memberships (
  company_id text NOT NULL REFERENCES wf_companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES wf_users(id) ON DELETE CASCADE,
  membership_role text NOT NULL DEFAULT 'owner' CHECK (membership_role IN ('owner','admin','operator','support','viewer')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(company_id,user_id)
);
CREATE INDEX IF NOT EXISTS wf_memberships_user_idx ON wf_memberships(user_id,status);
CREATE TABLE IF NOT EXISTS wf_projects (
  id text PRIMARY KEY,
  company_id text NOT NULL REFERENCES wf_companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','archived')),
  created_by uuid NOT NULL REFERENCES wf_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id)
);
CREATE TABLE IF NOT EXISTS wf_agents (
  id text PRIMARY KEY,
  company_id text NOT NULL REFERENCES wf_companies(id) ON DELETE CASCADE,
  project_id text,
  name text NOT NULL,
  role text NOT NULL,
  department text NOT NULL DEFAULT '',
  instructions text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','disabled')),
  autonomy_level text NOT NULL DEFAULT 'draft_only' CHECK (autonomy_level IN ('draft_only','approval_required')),
  created_by uuid NOT NULL REFERENCES wf_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id),
  FOREIGN KEY(company_id,project_id) REFERENCES wf_projects(company_id,id)
);
CREATE INDEX IF NOT EXISTS wf_agents_company_idx ON wf_agents(company_id,status);
CREATE TABLE IF NOT EXISTS wf_knowledge_files (
  id text PRIMARY KEY,
  company_id text NOT NULL REFERENCES wf_companies(id) ON DELETE CASCADE,
  project_id text,
  agent_id text,
  filename text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL CHECK(size_bytes BETWEEN 1 AND 2097152),
  content_base64 text NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES wf_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(company_id,project_id) REFERENCES wf_projects(company_id,id),
  FOREIGN KEY(company_id,agent_id) REFERENCES wf_agents(company_id,id)
);
CREATE INDEX IF NOT EXISTS wf_knowledge_company_idx ON wf_knowledge_files(company_id,created_at DESC);
CREATE TABLE IF NOT EXISTS wf_tasks (
  id text PRIMARY KEY,
  company_id text NOT NULL REFERENCES wf_companies(id) ON DELETE CASCADE,
  project_id text,
  agent_id text,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  priority text NOT NULL DEFAULT 'normal' CHECK(priority IN ('urgent','high','normal')),
  status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','in_progress','review','completed','blocked','cancelled')),
  created_by uuid NOT NULL REFERENCES wf_users(id),
  due_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id),
  FOREIGN KEY(company_id,project_id) REFERENCES wf_projects(company_id,id),
  FOREIGN KEY(company_id,agent_id) REFERENCES wf_agents(company_id,id)
);
CREATE INDEX IF NOT EXISTS wf_tasks_company_created_idx ON wf_tasks(company_id,created_at DESC);
CREATE TABLE IF NOT EXISTS wf_runs (
  id text PRIMARY KEY,
  company_id text NOT NULL REFERENCES wf_companies(id) ON DELETE CASCADE,
  task_id text NOT NULL,
  agent_id text,
  status text NOT NULL CHECK(status IN ('running','completed','failed')),
  input jsonb NOT NULL DEFAULT '{}'::jsonb,
  output jsonb,
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  FOREIGN KEY(company_id,task_id) REFERENCES wf_tasks(company_id,id) ON DELETE CASCADE,
  FOREIGN KEY(company_id,agent_id) REFERENCES wf_agents(company_id,id)
);
CREATE INDEX IF NOT EXISTS wf_runs_company_idx ON wf_runs(company_id,started_at DESC);
CREATE TABLE IF NOT EXISTS wf_approvals (
  id text PRIMARY KEY,
  company_id text NOT NULL REFERENCES wf_companies(id) ON DELETE CASCADE,
  task_id text,
  requested_by uuid NOT NULL REFERENCES wf_users(id),
  action_type text NOT NULL,
  action_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  decided_by uuid REFERENCES wf_users(id),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(company_id,task_id) REFERENCES wf_tasks(company_id,id)
);
CREATE TABLE IF NOT EXISTS wf_audit_events (
  id bigserial PRIMARY KEY,
  company_id text NOT NULL REFERENCES wf_companies(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES wf_users(id),
  actor_type text NOT NULL DEFAULT 'user',
  event_type text NOT NULL,
  resource_type text NOT NULL,
  resource_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wf_audit_company_idx ON wf_audit_events(company_id,created_at DESC);
CREATE TABLE IF NOT EXISTS wf_shifts (
  id text PRIMARY KEY,
  company_id text NOT NULL REFERENCES wf_companies(id) ON DELETE CASCADE,
  agent_id text NOT NULL,
  weekday smallint NOT NULL CHECK(weekday BETWEEN 0 AND 6),
  start_time time NOT NULL,
  end_time time NOT NULL,
  timezone text NOT NULL DEFAULT 'Africa/Cairo',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(company_id,agent_id) REFERENCES wf_agents(company_id,id)
);
CREATE TABLE IF NOT EXISTS wf_attendance (
  id text PRIMARY KEY,
  company_id text NOT NULL REFERENCES wf_companies(id) ON DELETE CASCADE,
  agent_id text NOT NULL,
  shift_id text,
  check_in timestamptz NOT NULL DEFAULT now(),
  check_out timestamptz,
  status text NOT NULL DEFAULT 'present' CHECK(status IN ('present','late','missed','completed')),
  notes text NOT NULL DEFAULT '',
  FOREIGN KEY(company_id,agent_id) REFERENCES wf_agents(company_id,id),
  FOREIGN KEY(shift_id) REFERENCES wf_shifts(id)
);
CREATE INDEX IF NOT EXISTS wf_attendance_company_idx ON wf_attendance(company_id,check_in DESC);
CREATE TABLE IF NOT EXISTS wf_daily_reports (
  id text PRIMARY KEY,
  company_id text NOT NULL REFERENCES wf_companies(id) ON DELETE CASCADE,
  agent_id text NOT NULL,
  report_date date NOT NULL DEFAULT CURRENT_DATE,
  report_type text NOT NULL CHECK(report_type IN ('start','end')),
  summary text NOT NULL,
  completed_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  pending_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(company_id,agent_id) REFERENCES wf_agents(company_id,id),
  UNIQUE(company_id,agent_id,report_date,report_type)
);
CREATE INDEX IF NOT EXISTS wf_reports_company_date_idx ON wf_daily_reports(company_id,report_date DESC);
