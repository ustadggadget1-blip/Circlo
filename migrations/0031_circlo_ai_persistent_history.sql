-- Durable, account-scoped Circlo AI conversations and message history.
CREATE TABLE ai_conversations (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New chat',
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deletedAt TEXT,
  UNIQUE(id,userId)
);
CREATE INDEX ai_conversations_user_updated_idx ON ai_conversations(userId,deletedAt,updatedAt DESC);
CREATE TABLE ai_messages (
  id TEXT PRIMARY KEY,
  conversationId TEXT NOT NULL,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('user','assistant')),
  text TEXT NOT NULL DEFAULT '',
  attachments TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(attachments)),
  status TEXT NOT NULL DEFAULT 'sent' CHECK(status IN ('pending','sent','failed','incomplete')),
  clientId TEXT,
  createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deletedAt TEXT,
  purgeAfter TEXT,
  FOREIGN KEY(conversationId,userId) REFERENCES ai_conversations(id,userId) ON DELETE CASCADE,
  UNIQUE(userId,clientId)
);
CREATE INDEX ai_messages_conversation_created_idx ON ai_messages(conversationId,userId,deletedAt,createdAt DESC);
CREATE INDEX ai_messages_purge_idx ON ai_messages(purgeAfter) WHERE purgeAfter IS NOT NULL;
CREATE TABLE ai_user_preferences (
  userId TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  saveHistory INTEGER NOT NULL DEFAULT 1 CHECK(saveHistory IN (0,1)),
  updatedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE ai_daily_usage (
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  usageDate TEXT NOT NULL,
  messages INTEGER NOT NULL DEFAULT 0 CHECK(messages>=0),
  PRIMARY KEY(userId,usageDate)
);
INSERT OR IGNORE INTO platform_settings(setting_key,setting_value) VALUES('circlo_ai_daily_limit','50');
INSERT INTO schema_migrations(migration_name) VALUES('0031_circlo_ai_persistent_history.sql');
