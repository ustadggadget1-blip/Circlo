UPDATE payout_currency_settings SET countries_json='["CM","CF","TD","CG","GQ","GA"]' WHERE currency='XAF';
UPDATE payout_currency_settings SET countries_json='["BJ","BF","CI","GW","ML","NE","SN","TG"]' WHERE currency='XOF';
INSERT INTO schema_migrations(migration_name) VALUES('0021_expand_global_payout_country_coverage.sql');
