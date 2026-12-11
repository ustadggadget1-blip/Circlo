-- Existing accounts accepted the original sign-up Terms and Privacy checkbox.
INSERT OR IGNORE INTO policy_acceptances(id,user_id,document_key,version,accepted_at)
SELECT lower(hex(randomblob(16))),p.user_id,'terms',1,COALESCE(p.terms_accepted_at,CURRENT_TIMESTAMP)
FROM profiles p WHERE p.terms_accepted_at IS NOT NULL;
INSERT OR IGNORE INTO policy_acceptances(id,user_id,document_key,version,accepted_at)
SELECT lower(hex(randomblob(16))),p.user_id,'privacy',1,COALESCE(p.terms_accepted_at,CURRENT_TIMESTAMP)
FROM profiles p WHERE p.terms_accepted_at IS NOT NULL;
UPDATE profiles SET accepted_terms_version=1,accepted_privacy_version=1 WHERE terms_accepted_at IS NOT NULL AND accepted_terms_version IS NULL;
INSERT INTO schema_migrations(migration_name) VALUES('0007_backfill_policy_acceptance.sql');
