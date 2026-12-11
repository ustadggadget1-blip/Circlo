-- Circlo auth completion: profile age/consent and account-scoped login lockout.
ALTER TABLE profiles ADD COLUMN birthday TEXT;
ALTER TABLE profiles ADD COLUMN terms_accepted_at TEXT;

CREATE TABLE auth_login_failures(
  key_hash TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  blocked_until TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX auth_login_failures_blocked_idx ON auth_login_failures(blocked_until);

CREATE TABLE auth_email_delivery(
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK(purpose IN('email_verification','password_reset')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN('queued','sent','failed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT,
  last_error TEXT
);
CREATE INDEX auth_email_delivery_user_idx ON auth_email_delivery(user_id,purpose,created_at DESC);

INSERT INTO schema_migrations(migration_name) VALUES('0003_auth_completion.sql');
