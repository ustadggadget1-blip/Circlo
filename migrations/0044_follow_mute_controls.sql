ALTER TABLE follows ADD COLUMN muted_at TEXT;
CREATE INDEX IF NOT EXISTS follows_feed_mute_idx ON follows(follower_id,muted_at,followed_user_id);
INSERT INTO schema_migrations(migration_name) VALUES('0044_follow_mute_controls.sql');
