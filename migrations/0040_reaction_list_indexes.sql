-- Indexes for the live who-reacted lists and stable cursor pagination.
CREATE INDEX IF NOT EXISTS post_reactions_recent_idx ON post_reactions(post_id,created_at DESC,user_id);
CREATE INDEX IF NOT EXISTS comment_reactions_recent_idx ON comment_reactions(comment_id,created_at DESC,user_id);
INSERT INTO schema_migrations(migration_name) VALUES('0040_reaction_list_indexes.sql');
