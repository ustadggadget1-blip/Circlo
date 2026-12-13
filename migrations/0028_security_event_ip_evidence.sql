-- Store encrypted IP evidence for authentication events so owners can investigate suspicious and suspended accounts.
ALTER TABLE security_events ADD COLUMN ip_encrypted TEXT;
ALTER TABLE security_events ADD COLUMN ip_encrypted_expires_at TEXT;

DROP TRIGGER IF EXISTS security_events_no_update;
CREATE TRIGGER security_events_no_update
BEFORE UPDATE ON security_events
WHEN NEW.id IS NOT OLD.id
  OR NEW.event_type IS NOT OLD.event_type
  OR NEW.ip_hash IS NOT OLD.ip_hash
  OR NEW.user_agent_hash IS NOT OLD.user_agent_hash
  OR NEW.metadata_json IS NOT OLD.metadata_json
  OR NEW.created_at IS NOT OLD.created_at
  OR (NEW.user_id IS NOT OLD.user_id AND NEW.user_id IS NOT NULL)
  OR NEW.ip_encrypted_expires_at IS NOT OLD.ip_encrypted_expires_at
  OR (NEW.ip_encrypted IS NOT OLD.ip_encrypted AND NOT (
    NEW.ip_encrypted IS NULL AND OLD.ip_encrypted IS NOT NULL
    AND OLD.ip_encrypted_expires_at IS NOT NULL
    AND datetime(OLD.ip_encrypted_expires_at)<=CURRENT_TIMESTAMP
  ))
BEGIN
  SELECT RAISE(ABORT, 'security_events are append-only except privacy anonymization and expired IP evidence cleanup');
END;

CREATE INDEX security_events_user_created_idx ON security_events(user_id,created_at DESC);
INSERT INTO schema_migrations(migration_name) VALUES('0028_security_event_ip_evidence.sql');
