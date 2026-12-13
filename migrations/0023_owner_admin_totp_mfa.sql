-- Owner authenticator-based multi-factor authentication.
CREATE TABLE admin_security_settings(
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  totp_secret_encrypted TEXT,
  pending_secret_encrypted TEXT,
  pending_expires_at TEXT,
  totp_enabled INTEGER NOT NULL DEFAULT 0 CHECK(totp_enabled IN(0,1)),
  last_used_step INTEGER,
  recovery_codes_json TEXT NOT NULL DEFAULT '[]',
  enabled_at TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO schema_migrations(migration_name) VALUES('0023_owner_admin_totp_mfa.sql');
