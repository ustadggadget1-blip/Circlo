-- Track admin activity so privileged sessions expire after 30 minutes of inactivity.
ALTER TABLE sessions ADD COLUMN last_seen_at TEXT;
UPDATE sessions SET last_seen_at=created_at WHERE last_seen_at IS NULL;
INSERT INTO schema_migrations(migration_name) VALUES('0017_admin_session_timeout.sql');
