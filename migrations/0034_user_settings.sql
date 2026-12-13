-- Account-scoped preferences for privacy, notifications, messages and recommendations.
CREATE TABLE user_settings(
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 section TEXT NOT NULL CHECK(section IN('privacy','notifications','messages','location')),
 settings_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(settings_json)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,section)
);
CREATE INDEX user_settings_updated_idx ON user_settings(user_id,updated_at DESC);
INSERT INTO schema_migrations(migration_name) VALUES('0034_user_settings.sql');
