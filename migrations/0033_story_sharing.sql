-- Stories are visible for 24 hours and media is stored in the existing R2 bucket.
CREATE TABLE stories(
 id TEXT PRIMARY KEY,
 author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 story_type TEXT NOT NULL CHECK(story_type IN('text','image','video')),
 body TEXT NOT NULL DEFAULT '',
 caption TEXT NOT NULL DEFAULT '',
 background_color TEXT NOT NULL DEFAULT 'navy' CHECK(background_color IN('navy','teal','light','rose')),
 audience TEXT NOT NULL DEFAULT 'friends' CHECK(audience IN('friends','public')),
 media_key TEXT,
 mime_type TEXT,
 byte_size INTEGER,
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN('draft','published','removed')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 expires_at TEXT NOT NULL
);
CREATE INDEX stories_feed_idx ON stories(status,expires_at,created_at DESC);
CREATE INDEX stories_author_idx ON stories(author_id,status,expires_at DESC);
CREATE TABLE story_views(
 story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
 viewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(story_id,viewer_id)
);
CREATE INDEX story_views_viewer_idx ON story_views(viewer_id,seen_at DESC);
INSERT INTO schema_migrations(migration_name) VALUES('0033_story_sharing.sql');
