-- AI-assisted text moderation for posts and comments. Store hashes and classifications, not duplicate content.
CREATE TABLE content_moderation_events(
 id TEXT PRIMARY KEY,
 target_type TEXT NOT NULL CHECK(target_type IN('post','comment')),
 target_id TEXT NOT NULL,
 author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
 status TEXT NOT NULL CHECK(status IN('allowed','blocked','review')),
 categories_json TEXT NOT NULL DEFAULT '[]',
 model_name TEXT NOT NULL,
 content_hash TEXT NOT NULL,
 error_code TEXT,
 reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 reviewed_at TEXT,
 review_reason TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(target_type,target_id)
);
CREATE INDEX content_moderation_status_created_idx ON content_moderation_events(status,created_at DESC);
CREATE INDEX content_moderation_author_created_idx ON content_moderation_events(author_id,created_at DESC);
INSERT OR IGNORE INTO platform_settings(setting_key,setting_value) VALUES('ai_content_moderation_enabled','0');
INSERT INTO schema_migrations(migration_name) VALUES('0025_ai_content_moderation.sql');
