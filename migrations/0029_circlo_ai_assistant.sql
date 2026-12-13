-- Circlo AI assistant conversation history and editable owner guidance.
CREATE TABLE circlo_ai_logs(
 id TEXT PRIMARY KEY,
 conversation_id TEXT NOT NULL,
 user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
 user_message TEXT NOT NULL,
 assistant_message TEXT NOT NULL,
 model_name TEXT NOT NULL,
 ip_hash TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX circlo_ai_logs_created_idx ON circlo_ai_logs(created_at DESC);
CREATE INDEX circlo_ai_logs_user_created_idx ON circlo_ai_logs(user_id,created_at DESC);
INSERT OR IGNORE INTO platform_settings(setting_key,setting_value) VALUES
 ('circlo_ai_enabled','1'),
 ('circlo_ai_owner_guidance',''),
 ('circlo_ai_knowledge','');
INSERT INTO schema_migrations(migration_name) VALUES('0029_circlo_ai_assistant.sql');
