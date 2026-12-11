ALTER TABLE data_export_requests ADD COLUMN download_token_hash TEXT;
CREATE UNIQUE INDEX data_export_token_idx ON data_export_requests(download_token_hash) WHERE download_token_hash IS NOT NULL;
INSERT INTO schema_migrations(migration_name) VALUES('0008_export_email_link.sql');
