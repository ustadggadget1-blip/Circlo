-- Seed the first published policy versions for Circlo.
INSERT INTO policy_versions(id,document_key,version,effective_date,title,content_json)
VALUES
('policy-terms-v1','terms',1,'2026-12-11','Terms of Service','{"source":"src/legalContent.ts","version":1,"effectiveDate":"2026-12-11"}'),
('policy-privacy-v1','privacy',1,'2026-12-11','Privacy Policy','{"source":"src/legalContent.ts","version":1,"effectiveDate":"2026-12-11"}'),
('policy-community-v1','community-standards',1,'2026-12-11','Community Standards','{"source":"src/legalContent.ts","version":1,"effectiveDate":"2026-12-11"}'),
('policy-cookies-v1','cookies',1,'2026-12-11','Cookie Policy','{"source":"src/legalContent.ts","version":1,"effectiveDate":"2026-12-11"}'),
('policy-ads-v1','ads-policy',1,'2026-12-11','Advertising Policy','{"source":"src/legalContent.ts","version":1,"effectiveDate":"2026-12-11"}'),
('policy-monetization-v1','monetization-terms',1,'2026-12-11','Monetization Terms','{"source":"src/legalContent.ts","version":1,"effectiveDate":"2026-12-11"}'),
('policy-refund-v1','refund-policy',1,'2026-12-11','Refund Policy','{"source":"src/legalContent.ts","version":1,"effectiveDate":"2026-12-11"}');
INSERT INTO schema_migrations(migration_name) VALUES('0005_seed_legal_policies.sql');
