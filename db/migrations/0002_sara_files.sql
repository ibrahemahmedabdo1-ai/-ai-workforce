-- Personal file storage for Sara only; separate from all company databases.
CREATE TABLE IF NOT EXISTS sara_files (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL,
  filename text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 3500000),
  data_base64 text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sara_files_owner_created_idx ON sara_files(owner_id, created_at DESC);
