-- Stories expire automatically after 24 hours; Reels remain published until removed.
CREATE TABLE stories(
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 caption TEXT NOT NULL DEFAULT '',
 audience TEXT NOT NULL DEFAULT 'friends' CHECK(audience IN('public','friends')),
 object_key TEXT NOT NULL UNIQUE,
 mime_type TEXT NOT NULL CHECK(mime_type IN('image/jpeg','image/png','image/webp','video/mp4','video/webm')),
 byte_size INTEGER NOT NULL CHECK(byte_size>0 AND byte_size<=20971520),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 expires_at TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN('active','removed'))
);
CREATE INDEX stories_feed_idx ON stories(status,expires_at,created_at DESC);
CREATE INDEX stories_owner_idx ON stories(owner_id,status,expires_at DESC);
CREATE TABLE story_views(
 story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
 viewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 viewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(story_id,viewer_id)
);
CREATE TABLE reels(
 id TEXT PRIMARY KEY,
 creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 caption TEXT NOT NULL DEFAULT '',
 audience TEXT NOT NULL DEFAULT 'public' CHECK(audience IN('public','friends')),
 object_key TEXT NOT NULL UNIQUE,
 mime_type TEXT NOT NULL CHECK(mime_type IN('video/mp4','video/webm')),
 byte_size INTEGER NOT NULL CHECK(byte_size>0 AND byte_size<=52428800),
 duration_ms INTEGER NOT NULL CHECK(duration_ms BETWEEN 1000 AND 90000),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 status TEXT NOT NULL DEFAULT 'published' CHECK(status IN('published','removed'))
);
CREATE INDEX reels_feed_idx ON reels(status,created_at DESC);
CREATE INDEX reels_creator_idx ON reels(creator_id,status,created_at DESC);
CREATE TABLE reel_views(
 reel_id TEXT NOT NULL REFERENCES reels(id) ON DELETE CASCADE,
 viewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 viewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(reel_id,viewer_id)
);
CREATE TABLE reel_reactions(
 reel_id TEXT NOT NULL REFERENCES reels(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reaction TEXT NOT NULL DEFAULT 'like' CHECK(reaction IN('like','love')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(reel_id,user_id)
);
