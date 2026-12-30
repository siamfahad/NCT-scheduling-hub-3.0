CREATE TABLE IF NOT EXISTS nct_workspaces (id text PRIMARY KEY, mode text NOT NULL CHECK (mode IN ('demo','production')), expires_at timestamptz);
CREATE TABLE IF NOT EXISTS nct_accounts (id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, workspace_id text NOT NULL REFERENCES nct_workspaces(id) ON DELETE CASCADE, username text NOT NULL, email text NOT NULL, password_hash text NOT NULL, role integer NOT NULL CHECK(role IN (1,2,3)), UNIQUE(workspace_id,email));
CREATE TABLE IF NOT EXISTS nct_sessions (token_hash text PRIMARY KEY, workspace_id text NOT NULL REFERENCES nct_workspaces(id) ON DELETE CASCADE, account_id integer REFERENCES nct_accounts(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS nct_records (id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, workspace_id text NOT NULL REFERENCES nct_workspaces(id) ON DELETE CASCADE, kind text NOT NULL, data jsonb NOT NULL);
CREATE INDEX IF NOT EXISTS nct_records_scope ON nct_records(workspace_id,kind);
CREATE TABLE IF NOT EXISTS nct_files (workspace_id text REFERENCES nct_workspaces(id) ON DELETE CASCADE, name text, type text NOT NULL, content bytea NOT NULL, PRIMARY KEY(workspace_id,name));
CREATE TABLE IF NOT EXISTS nct_attempts (key text PRIMARY KEY, count integer NOT NULL, expires_at timestamptz NOT NULL);
INSERT INTO nct_workspaces(id,mode) VALUES ('production','production') ON CONFLICT DO NOTHING;
