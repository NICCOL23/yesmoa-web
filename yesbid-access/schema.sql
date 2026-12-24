CREATE TABLE IF NOT EXISTS yesbid_sessions (
  token_hash text PRIMARY KEY,
  payload text NOT NULL,
  expires_at bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS yesbid_sessions_expiry ON yesbid_sessions(expires_at);
CREATE TABLE IF NOT EXISTS yesbid_notices (
  id uuid PRIMARY KEY,
  source_key text UNIQUE NOT NULL,
  feed text NOT NULL,
  payload jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS yesbid_notices_feed ON yesbid_notices(feed);
