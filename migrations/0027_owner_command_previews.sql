-- One-time, short-lived owner command previews. Only allowlisted operations are executable.
CREATE TABLE owner_command_previews(
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL UNIQUE,
 command TEXT NOT NULL CHECK(command IN('revoke_sessions','incident_status','unblock_ip')),
 payload_json TEXT NOT NULL,
 reason TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 used_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX owner_command_previews_owner_created_idx ON owner_command_previews(owner_id,created_at DESC);
CREATE INDEX owner_command_previews_expiry_idx ON owner_command_previews(expires_at,used_at);
INSERT INTO schema_migrations(migration_name) VALUES('0027_owner_command_previews.sql');
