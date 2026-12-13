-- Security operations center: durable incident tracking, owner-visible investigations and response.
CREATE TABLE system_incidents(
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL CHECK(source IN('http_error','admin_access_denied','middleware_error','security_alert')),
  severity TEXT NOT NULL DEFAULT 'medium' CHECK(severity IN('low','medium','high','critical')),
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN('open','investigating','resolved','false_positive')),
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  route TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT '',
  response_status INTEGER,
  message TEXT NOT NULL DEFAULT '',
  ip_hash TEXT,
  user_agent_hash TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TEXT,
  resolved_by TEXT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX system_incidents_status_created_idx ON system_incidents(status,created_at DESC);
CREATE INDEX system_incidents_source_created_idx ON system_incidents(source,created_at DESC);
CREATE INDEX system_incidents_user_created_idx ON system_incidents(user_id,created_at DESC);
CREATE INDEX security_events_type_created_idx ON security_events(event_type,created_at DESC);
INSERT INTO schema_migrations(migration_name) VALUES('0022_admin_security_operations_center.sql');
