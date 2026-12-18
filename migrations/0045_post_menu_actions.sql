-- Per-account post menu preferences and owner profile pinning.
CREATE TABLE saved_posts (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
 saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,post_id)
);
CREATE INDEX saved_posts_user_idx ON saved_posts(user_id,saved_at DESC);
CREATE TABLE post_user_preferences (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
 notifications_enabled INTEGER NOT NULL DEFAULT 0 CHECK(notifications_enabled IN(0,1)),
 hidden_at TEXT,
 PRIMARY KEY(user_id,post_id)
);
CREATE TABLE snoozed_users (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 snoozed_until TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,author_id),
 CHECK(user_id<>author_id)
);
ALTER TABLE posts ADD COLUMN pinned_at TEXT;
CREATE INDEX posts_profile_pin_idx ON posts(author_id,pinned_at DESC,created_at DESC);
INSERT INTO schema_migrations(migration_name) VALUES('0045_post_menu_actions.sql');
