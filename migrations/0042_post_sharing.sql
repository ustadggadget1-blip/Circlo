-- Durable post sharing, embedded copies, and live counts.
CREATE TABLE shares (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
 original_post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
 type TEXT NOT NULL CHECK(type IN ('feed','story','message','group')),
 target_id TEXT,
 caption TEXT NOT NULL DEFAULT '',
 audience TEXT NOT NULL CHECK(audience IN ('public','friends')),
 idempotency_key TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 deleted_at TEXT,
 UNIQUE(user_id,idempotency_key)
);
CREATE INDEX shares_original_created_idx ON shares(original_post_id,created_at DESC,id DESC);
CREATE INDEX shares_user_created_idx ON shares(user_id,created_at DESC);
CREATE INDEX shares_recent_dedupe_idx ON shares(user_id,original_post_id,type,target_id,created_at DESC);
ALTER TABLE posts ADD COLUMN shared_post_id TEXT REFERENCES posts(id);
ALTER TABLE posts ADD COLUMN share_id TEXT REFERENCES shares(id);
ALTER TABLE posts ADD COLUMN sharing_enabled INTEGER NOT NULL DEFAULT 1 CHECK(sharing_enabled IN (0,1));
CREATE INDEX posts_shared_post_idx ON posts(shared_post_id,created_at DESC);
ALTER TABLE stories ADD COLUMN shared_post_id TEXT REFERENCES posts(id);
ALTER TABLE stories ADD COLUMN share_id TEXT REFERENCES shares(id);
ALTER TABLE messages ADD COLUMN shared_post_id TEXT REFERENCES posts(id);
ALTER TABLE messages ADD COLUMN share_id TEXT REFERENCES shares(id);
INSERT INTO schema_migrations(migration_name) VALUES('0042_post_sharing.sql');
