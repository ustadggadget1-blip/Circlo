-- Keep top-level comments and their replies fast to load in stable chronological order.
CREATE INDEX IF NOT EXISTS post_comments_thread_idx
 ON post_comments(post_id,parent_id,created_at,id);
INSERT INTO schema_migrations(migration_name) VALUES('0035_comment_thread_index.sql');
