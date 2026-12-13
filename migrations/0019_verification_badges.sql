-- Separate normal and paid verification states.
ALTER TABLE profiles ADD COLUMN paid_verified INTEGER NOT NULL DEFAULT 0 CHECK(paid_verified IN(0,1));
ALTER TABLE profiles ADD COLUMN verification_updated_at TEXT;
ALTER TABLE profiles ADD COLUMN verification_updated_by TEXT REFERENCES users(id);
INSERT INTO schema_migrations(migration_name) VALUES('0019_verification_badges.sql');
