-- Backfill signed-in legacy Circlo AI exchanges into durable user history.
INSERT OR IGNORE INTO ai_conversations(id,userId,title,createdAt,updatedAt)
SELECT conversation_id,user_id,substr(coalesce(nullif(user_message,''),'New chat'),1,72),MIN(created_at),MAX(created_at)
FROM circlo_ai_logs WHERE user_id IS NOT NULL GROUP BY conversation_id,user_id;
INSERT OR IGNORE INTO ai_messages(id,conversationId,userId,role,text,attachments,status,clientId,createdAt)
SELECT id||'-u',conversation_id,user_id,'user',user_message,'[]','sent','legacy-user:'||id,created_at
FROM circlo_ai_logs WHERE user_id IS NOT NULL;
INSERT OR IGNORE INTO ai_messages(id,conversationId,userId,role,text,attachments,status,clientId,createdAt)
SELECT id||'-a',conversation_id,user_id,'assistant',assistant_message,'[]','sent','legacy-assistant:'||id,datetime(created_at,'+1 second')
FROM circlo_ai_logs WHERE user_id IS NOT NULL;
INSERT INTO schema_migrations(migration_name) VALUES('0032_backfill_circlo_ai_history.sql');
