-- Owner-managed temporary IP blocks and encrypted IP evidence.
ALTER TABLE system_incidents ADD COLUMN ip_encrypted TEXT;
ALTER TABLE system_incidents ADD COLUMN ip_encrypted_expires_at TEXT;
CREATE TABLE security_ip_blocks(
 id TEXT PRIMARY KEY,
 ip_hash TEXT NOT NULL,
 ip_encrypted TEXT,
 reason TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN('active','revoked')),
 expires_at TEXT NOT NULL,
 created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 revoked_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 revoked_at TEXT,
 revoke_reason TEXT
);
CREATE INDEX security_ip_blocks_active_idx ON security_ip_blocks(ip_hash,status,expires_at);
CREATE INDEX security_ip_blocks_created_idx ON security_ip_blocks(created_at DESC);
CREATE TRIGGER security_ip_blocks_no_delete BEFORE DELETE ON security_ip_blocks BEGIN SELECT RAISE(ABORT,'security IP block history cannot be deleted'); END;
CREATE TRIGGER security_ip_blocks_evidence_immutable BEFORE UPDATE ON security_ip_blocks
WHEN NEW.id IS NOT OLD.id OR NEW.ip_hash IS NOT OLD.ip_hash OR (NEW.ip_encrypted IS NOT OLD.ip_encrypted AND NOT (NEW.ip_encrypted IS NULL AND OLD.ip_encrypted IS NOT NULL AND datetime(OLD.expires_at)<=CURRENT_TIMESTAMP)) OR NEW.reason IS NOT OLD.reason OR NEW.expires_at IS NOT OLD.expires_at OR (NEW.created_by IS NOT OLD.created_by AND NOT (NEW.created_by IS NULL AND OLD.created_by IS NOT NULL)) OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT,'security IP block evidence is immutable'); END;
CREATE TRIGGER system_incidents_ip_encrypted_immutable BEFORE UPDATE ON system_incidents
WHEN NEW.ip_encrypted_expires_at IS NOT OLD.ip_encrypted_expires_at OR (NEW.ip_encrypted IS NOT OLD.ip_encrypted AND NOT (NEW.ip_encrypted IS NULL AND OLD.ip_encrypted IS NOT NULL AND OLD.ip_encrypted_expires_at IS NOT NULL AND datetime(OLD.ip_encrypted_expires_at)<=CURRENT_TIMESTAMP))
BEGIN SELECT RAISE(ABORT,'encrypted incident IP evidence is immutable'); END;

INSERT INTO schema_migrations(migration_name) VALUES('0026_owner_ip_threat_controls.sql');
