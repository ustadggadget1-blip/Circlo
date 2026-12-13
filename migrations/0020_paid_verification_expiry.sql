ALTER TABLE profiles ADD COLUMN verification_expires_at TEXT;
INSERT INTO schema_migrations(migration_name) VALUES('0020_paid_verification_expiry.sql');
