-- Privacy controls, account lifecycle and export delivery.
ALTER TABLE users ADD COLUMN deactivated_at TEXT;
CREATE TABLE account_deletion_requests(
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','cancelled','completed')),
 requested_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 scheduled_for TEXT NOT NULL,
 completed_at TEXT
);
CREATE INDEX account_deletion_user_idx ON account_deletion_requests(user_id,status,requested_at DESC);
CREATE TABLE user_ad_preferences(
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 personalised_ads INTEGER NOT NULL DEFAULT 1 CHECK(personalised_ads IN(0,1)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO schema_migrations(migration_name) VALUES('0006_privacy_controls.sql');
