-- Preview migration: personal Sara storage. Safe to run repeatedly.
CREATE TABLE IF NOT EXISTS public.sara_tasks (
 id uuid PRIMARY KEY, owner_id text NOT NULL, title text NOT NULL,
 details text NOT NULL DEFAULT '', priority text NOT NULL DEFAULT 'عادية',
 status text NOT NULL DEFAULT 'مفتوحة', due_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.sara_events (
 id uuid PRIMARY KEY, owner_id text NOT NULL, title text NOT NULL,
 details text NOT NULL DEFAULT '', starts_at timestamptz NOT NULL, ends_at timestamptz,
 kind text NOT NULL DEFAULT 'موعد', status text NOT NULL DEFAULT 'مجدول',
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sara_tasks_owner_due_idx ON public.sara_tasks(owner_id,due_at);
CREATE INDEX IF NOT EXISTS sara_events_owner_start_idx ON public.sara_events(owner_id,starts_at);
