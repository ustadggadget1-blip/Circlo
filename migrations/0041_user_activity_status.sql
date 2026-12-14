-- Private, opt-out activity status for direct conversations.
ALTER TABLE users ADD COLUMN last_active_at TEXT;
CREATE INDEX users_last_active_idx ON users(last_active_at);
