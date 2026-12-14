-- Preserve the root thread and the person a reply addresses, including replies to replies.
ALTER TABLE post_comments ADD COLUMN root_comment_id TEXT REFERENCES post_comments(id) ON DELETE CASCADE;
ALTER TABLE post_comments ADD COLUMN reply_to_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
UPDATE post_comments
 SET root_comment_id=CASE WHEN parent_id IS NULL THEN id ELSE COALESCE((SELECT parent_id FROM post_comments parent WHERE parent.id=post_comments.parent_id),parent_id) END,
     reply_to_user_id=CASE WHEN parent_id IS NULL THEN NULL ELSE (SELECT author_id FROM post_comments parent WHERE parent.id=post_comments.parent_id) END;
CREATE INDEX IF NOT EXISTS post_comments_root_thread_idx
 ON post_comments(post_id,root_comment_id,created_at,id);
INSERT INTO schema_migrations(migration_name) VALUES('0036_comment_thread_metadata.sql');
