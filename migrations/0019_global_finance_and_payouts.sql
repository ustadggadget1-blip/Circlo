-- Global wallet payouts, platform withdrawals and editable monetization prices.
-- Circlo keeps the internal ledger in USD; Flutterwave converts USD source funds to
-- supported destination currencies using a fresh transfer-rate quote per payout.
DROP TRIGGER IF EXISTS wallets_usd_insert;
DROP TRIGGER IF EXISTS wallets_usd_update;
DROP TRIGGER IF EXISTS wallet_ledger_usd_insert;
DROP TRIGGER IF EXISTS wallet_ledger_usd_update;
DROP TRIGGER IF EXISTS marketplace_listings_usd_insert;
DROP TRIGGER IF EXISTS marketplace_listings_usd_update;
DROP TRIGGER IF EXISTS marketplace_orders_usd_insert;
DROP TRIGGER IF EXISTS marketplace_orders_usd_update;
DROP TRIGGER IF EXISTS ad_campaigns_usd_insert;
DROP TRIGGER IF EXISTS ad_campaigns_usd_update;
DROP TRIGGER IF EXISTS ad_reservations_usd_insert;
DROP TRIGGER IF EXISTS ad_reservations_usd_update;
DROP TRIGGER IF EXISTS ad_pricing_usd_insert;
DROP TRIGGER IF EXISTS ad_pricing_usd_update;
DROP TRIGGER IF EXISTS platform_revenue_usd_insert;
DROP TRIGGER IF EXISTS platform_revenue_usd_update;
DROP TRIGGER IF EXISTS ad_adjustments_usd_insert;
DROP TRIGGER IF EXISTS ad_adjustments_usd_update;
DROP TRIGGER IF EXISTS coin_packages_usd_insert;
DROP TRIGGER IF EXISTS coin_packages_usd_update;
DROP TRIGGER IF EXISTS creator_subscriptions_usd_insert;
DROP TRIGGER IF EXISTS creator_subscriptions_usd_update;
DROP TRIGGER IF EXISTS payments_usd_insert;
DROP TRIGGER IF EXISTS payments_usd_update;

ALTER TABLE payments ADD COLUMN provider_transaction_id TEXT;\nALTER TABLE payments ADD COLUMN provider_amount_minor INTEGER;
ALTER TABLE payments ADD COLUMN provider_currency TEXT NOT NULL DEFAULT 'USD';
ALTER TABLE payments ADD COLUMN provider_minor_unit INTEGER NOT NULL DEFAULT 2 CHECK(provider_minor_unit BETWEEN 0 AND 3);
ALTER TABLE payments ADD COLUMN fx_rate REAL NOT NULL DEFAULT 1;

CREATE TABLE payment_refunds(
 id TEXT PRIMARY KEY,
 payment_id TEXT NOT NULL UNIQUE REFERENCES payments(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 provider_refund_id TEXT,
 provider_reference TEXT NOT NULL UNIQUE,
 provider_amount_minor INTEGER NOT NULL CHECK(provider_amount_minor>0),
 wallet_debit_minor INTEGER NOT NULL CHECK(wallet_debit_minor>0),
 currency TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'processing' CHECK(status IN('processing','completed','failed','reconciliation_required')),
 reason TEXT NOT NULL,
 failure_reason TEXT,
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX payment_refunds_status_idx ON payment_refunds(status,created_at DESC);

CREATE TABLE payout_currency_settings(
 currency TEXT PRIMARY KEY,
 currency_name TEXT NOT NULL,
 minor_unit INTEGER NOT NULL DEFAULT 2 CHECK(minor_unit BETWEEN 0 AND 3),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),
 countries_json TEXT NOT NULL DEFAULT '[]',
 updated_by TEXT REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO payout_currency_settings(currency,currency_name,minor_unit,countries_json) VALUES
 ('USD','US Dollar',2,'["US","NG"]'),
 ('GBP','Pound Sterling',2,'["GB"]'),
 ('EUR','Euro',2,'["SEPA"]'),
 ('NGN','Nigerian Naira',2,'["NG"]'),
 ('GHS','Ghanaian Cedi',2,'["GH"]'),
 ('KES','Kenyan Shilling',2,'["KE"]'),
 ('UGX','Ugandan Shilling',0,'["UG"]'),
 ('TZS','Tanzanian Shilling',2,'["TZ"]'),
 ('ZAR','South African Rand',2,'["ZA"]'),
 ('XAF','Central African CFA Franc',0,'["CM"]'),
 ('XOF','West African CFA Franc',0,'["CI","SN"]'),
 ('MWK','Malawian Kwacha',2,'["MW"]'),
 ('SLL','Sierra Leonean Leone',2,'["SL"]'),
 ('ZMW','Zambian Kwacha',2,'["ZM"]'),
 ('RWF','Rwandan Franc',0,'["RW"]');

CREATE TABLE finance_pricing(
 price_key TEXT PRIMARY KEY,
 label TEXT NOT NULL,
 amount_minor INTEGER NOT NULL CHECK(amount_minor>=0),
 currency TEXT NOT NULL DEFAULT 'USD',
 billing_period TEXT NOT NULL DEFAULT 'one_time' CHECK(billing_period IN('one_time','monthly','yearly','per_1000')),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),
 updated_by TEXT REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO finance_pricing(price_key,label,amount_minor,currency,billing_period) VALUES
 ('wallet_topup_min','Minimum wallet top-up',500,'USD','one_time'),
 ('wallet_topup_max','Maximum wallet top-up',1000000,'USD','one_time'),
 ('payout_min','Minimum creator withdrawal',1000,'USD','one_time'),
 ('payout_fee_percent','Creator payout service fee basis points',150,'USD','one_time'),
 ('paid_verification','Paid verification badge',499,'USD','yearly'),
 ('creator_subscription_default','Creator subscription default',499,'USD','monthly'),
 ('paid_group_default','Paid group membership default',299,'USD','monthly'),
 ('pay_to_view_default','Pay-to-view content default',99,'USD','one_time'),
 ('boost_default','Post/profile boost default',199,'USD','one_time'),
 ('tip_min','Minimum creator tip',100,'USD','one_time'),
 ('coin_100','100 coins',99,'USD','one_time'),
 ('coin_500','500 coins',449,'USD','one_time'),
 ('coin_1000','1,000 coins',849,'USD','one_time'),
 ('coin_5000','5,000 coins',3999,'USD','one_time');

UPDATE coin_packages SET price_minor=CASE coins WHEN 100 THEN 99 WHEN 500 THEN 449 WHEN 1000 THEN 849 WHEN 5000 THEN 3999 ELSE price_minor END WHERE currency='USD' AND price_minor=0;

CREATE TABLE payout_requests(
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id),
 source_wallet_id TEXT NOT NULL REFERENCES wallets(id),
 source_amount_minor INTEGER NOT NULL CHECK(source_amount_minor>0),
 transfer_source_minor INTEGER NOT NULL CHECK(transfer_source_minor>0),
 service_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK(service_fee_minor>=0),
 source_currency TEXT NOT NULL DEFAULT 'USD',
 destination_amount_minor INTEGER NOT NULL CHECK(destination_amount_minor>0),
 destination_currency TEXT NOT NULL,
 country_code TEXT NOT NULL,
 payout_method TEXT NOT NULL DEFAULT 'bank' CHECK(payout_method IN('bank','mobile_money')),
 bank_code TEXT NOT NULL,
 bank_name TEXT,
 account_name TEXT NOT NULL,
 account_ciphertext TEXT NOT NULL,
 fx_rate REAL NOT NULL CHECK(fx_rate>0),
 provider_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK(provider_fee_minor>=0),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','processing','paid','rejected','failed')),
 provider_transfer_id TEXT,
 provider_reference TEXT NOT NULL UNIQUE,
 failure_reason TEXT,
 reviewed_by TEXT REFERENCES users(id),
 reviewed_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX payout_requests_user_idx ON payout_requests(user_id,created_at DESC);
CREATE INDEX payout_requests_status_idx ON payout_requests(status,created_at DESC);

CREATE TABLE admin_withdrawals(
 id TEXT PRIMARY KEY,
 admin_id TEXT NOT NULL REFERENCES users(id),
 source_amount_minor INTEGER NOT NULL CHECK(source_amount_minor>0),
 source_currency TEXT NOT NULL DEFAULT 'USD',
 destination_amount_minor INTEGER NOT NULL CHECK(destination_amount_minor>0),
 destination_currency TEXT NOT NULL,
 country_code TEXT NOT NULL,
 bank_code TEXT NOT NULL,
 bank_name TEXT,
 account_name TEXT NOT NULL,
 account_ciphertext TEXT NOT NULL,
 fx_rate REAL NOT NULL CHECK(fx_rate>0),
 provider_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK(provider_fee_minor>=0),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','processing','paid','cancelled','failed')),
 provider_transfer_id TEXT,
 provider_reference TEXT NOT NULL UNIQUE,
 failure_reason TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX admin_withdrawals_status_idx ON admin_withdrawals(status,created_at DESC);

-- Sensible editable launch defaults for ads and server-side reach policies.
INSERT OR IGNORE INTO ad_pricing_settings(currency,min_budget_minor,min_duration_days,max_duration_days,cpm_minor,cpc_minor,tax_percentage,platform_fee_percentage,active)
VALUES('USD',500,1,30,250,10,0,10,1);
INSERT OR IGNORE INTO reach_policies(id,account_type,organic_daily_cap,max_campaign_budget_minor,max_audience,frequency_cap,settings_json)
VALUES
 ('reach-personal','personal',20,10000000,1000000,3,'{"default":"launch"}'),
 ('reach-creator','creator',50,10000000,1000000,3,'{"default":"launch"}'),
 ('reach-business','business',50,10000000,1000000,3,'{"default":"launch"}');

INSERT INTO schema_migrations(migration_name) VALUES('0019_global_finance_and_payouts.sql');
