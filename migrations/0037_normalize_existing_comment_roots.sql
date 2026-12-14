-- Normalize any historical multi-level replies to their original top-level thread.
WITH RECURSIVE comment_threads(comment_id,root_id) AS (
 SELECT id,id FROM post_comments WHERE parent_id IS NULL
 UNION ALL
 SELECT child.id,thread.root_id
 FROM post_comments child JOIN comment_threads thread ON child.parent_id=thread.comment_id
)
UPDATE post_comments
 SET root_comment_id=(SELECT thread.root_id FROM comment_threads thread WHERE thread.comment_id=post_comments.id)
 WHERE EXISTS(SELECT 1 FROM comment_threads thread WHERE thread.comment_id=post_comments.id);
INSERT INTO schema_migrations(migration_name) VALUES('0037_normalize_existing_comment_roots.sql');
