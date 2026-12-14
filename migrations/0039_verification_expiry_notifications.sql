CREATE TABLE IF NOT EXISTS verification_notice_log(
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 event_type TEXT NOT NULL CHECK(event_type IN ('verification_expiring','verification_expired')),
 verified_until TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,event_type,verified_until)
);
CREATE INDEX IF NOT EXISTS verification_notice_due_idx ON verification_notice_log(event_type,verified_until);
INSERT INTO schema_migrations(migration_name) VALUES ('0039_verification_expiry_notifications.sql');