-- Separate user follows from friendships; retain existing relationships.
CREATE INDEX IF NOT EXISTS follows_followed_user_idx
  ON follows(followed_user_id, created_at DESC, follower_id);
CREATE INDEX IF NOT EXISTS notifications_follow_group_idx
  ON notifications(user_id, type, created_at DESC, actor_id);

-- Existing friends follow one another automatically. Keep existing follows untouched.
INSERT OR IGNORE INTO follows(follower_id, followed_user_id)
SELECT requester_id, addressee_id FROM friendships WHERE status='accepted';
INSERT OR IGNORE INTO follows(follower_id, followed_user_id)
SELECT addressee_id, requester_id FROM friendships WHERE status='accepted';

INSERT INTO schema_migrations(migration_name) VALUES('0043_follow_relationships.sql');
