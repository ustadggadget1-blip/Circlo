-- Prevent ordinary application queries from rewriting forensic security history.
CREATE TRIGGER security_events_no_update
BEFORE UPDATE ON security_events
WHEN NEW.id IS NOT OLD.id
  OR NEW.event_type IS NOT OLD.event_type
  OR NEW.ip_hash IS NOT OLD.ip_hash
  OR NEW.user_agent_hash IS NOT OLD.user_agent_hash
  OR NEW.metadata_json IS NOT OLD.metadata_json
  OR NEW.created_at IS NOT OLD.created_at
  OR (NEW.user_id IS NOT OLD.user_id AND NEW.user_id IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT, 'security_events are append-only except privacy anonymization');
END;
CREATE TRIGGER security_events_no_delete
BEFORE DELETE ON security_events
BEGIN
  SELECT RAISE(ABORT, 'security_events are append-only');
END;
CREATE TRIGGER admin_audit_log_no_update
BEFORE UPDATE ON admin_audit_log
BEGIN
  SELECT RAISE(ABORT, 'admin_audit_log is append-only');
END;
CREATE TRIGGER admin_audit_log_no_delete
BEFORE DELETE ON admin_audit_log
BEGIN
  SELECT RAISE(ABORT, 'admin_audit_log is append-only');
END;
CREATE TRIGGER system_incidents_no_delete
BEFORE DELETE ON system_incidents
BEGIN
  SELECT RAISE(ABORT, 'system_incidents cannot be deleted');
END;
CREATE TRIGGER system_incidents_evidence_immutable
BEFORE UPDATE ON system_incidents
WHEN NEW.id IS NOT OLD.id
  OR NEW.source IS NOT OLD.source
  OR NEW.severity IS NOT OLD.severity
  OR (NEW.user_id IS NOT OLD.user_id AND NEW.user_id IS NOT NULL)
  OR NEW.route IS NOT OLD.route
  OR NEW.method IS NOT OLD.method
  OR NEW.response_status IS NOT OLD.response_status
  OR NEW.message IS NOT OLD.message
  OR NEW.ip_hash IS NOT OLD.ip_hash
  OR NEW.user_agent_hash IS NOT OLD.user_agent_hash
  OR NEW.metadata_json IS NOT OLD.metadata_json
  OR NEW.created_at IS NOT OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'incident evidence is immutable; only investigation state may change');
END;
INSERT INTO schema_migrations(migration_name) VALUES('0024_append_only_security_audit.sql');
