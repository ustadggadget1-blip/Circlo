-- Circlo monetization foundation: campaign reservations, pricing, delivery controls and immutable revenue snapshots.
-- All monetary amounts are integer minor units. Do not accept client-calculated amounts or reach as authoritative.

-- Revenue percentages are snapshotted per transaction in wallet_ledger and platform_revenue_entries.
INSERT OR IGNORE INTO platform_revenue_settings(revenue_type,platform_percentage,active) VALUES
 ('gifts_tips',30,1),
 ('creator_subscriptions',20,1),
 ('paid_groups',20,1),
 ('pay_to_view',20,1),
 ('boosts_promotions',100,1),
 ('coin_sales',100,1),
 ('verification',100,1);

-- Campaign lifecycle and reservation accounting.
ALTER TABLE ad_campaigns ADD COLUMN reserved_minor INTEGER NOT NULL DEFAULT 0 CHECK(reserved_minor>=0);
ALTER TABLE ad_campaigns ADD COLUMN platform_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK(platform_fee_minor>=0);
ALTER TABLE ad_campaigns ADD COLUMN tax_minor INTEGER NOT NULL DEFAULT 0 CHECK(tax_minor>=0);
ALTER TABLE ad_campaigns ADD COLUMN daily_budget_minor INTEGER CHECK(daily_budget_minor IS NULL OR daily_budget_minor>=0);
ALTER TABLE ad_campaigns ADD COLUMN estimated_reach INTEGER CHECK(estimated_reach IS NULL OR estimated_reach>=0);
ALTER TABLE ad_campaigns ADD COLUMN payment_source TEXT NOT NULL DEFAULT 'wallet' CHECK(payment_source IN('wallet','flutterwave','admin_credit'));
ALTER TABLE ad_campaigns ADD COLUMN submitted_at TEXT;
ALTER TABLE ad_campaigns ADD COLUMN stopped_at TEXT;
ALTER TABLE ad_campaigns ADD COLUMN refunded_minor INTEGER NOT NULL DEFAULT 0 CHECK(refunded_minor>=0);
ALTER TABLE ad_campaigns ADD COLUMN approved_at TEXT;
ALTER TABLE ad_campaigns ADD COLUMN approval_note TEXT;

-- Creative and delivery metadata. Existing targeting_json and placements_json remain the canonical validated campaign settings.
ALTER TABLE ads ADD COLUMN call_to_action TEXT;
ALTER TABLE ads ADD COLUMN creative_type TEXT NOT NULL DEFAULT 'text' CHECK(creative_type IN('text','image','video'));
ALTER TABLE ads ADD COLUMN created_by_admin_id TEXT REFERENCES users(id);

-- Admin-controlled pricing. A campaign cannot be submitted until an active pricing row exists for its currency.
CREATE TABLE ad_pricing_settings(
 currency TEXT PRIMARY KEY,
 min_budget_minor INTEGER NOT NULL CHECK(min_budget_minor>0),
 min_duration_days INTEGER NOT NULL DEFAULT 1 CHECK(min_duration_days BETWEEN 1 AND 30),
 max_duration_days INTEGER NOT NULL DEFAULT 30 CHECK(max_duration_days BETWEEN 1 AND 30),
 cpm_minor INTEGER NOT NULL CHECK(cpm_minor>=0),
 cpc_minor INTEGER NOT NULL CHECK(cpc_minor>=0),
 tax_percentage REAL NOT NULL DEFAULT 0 CHECK(tax_percentage BETWEEN 0 AND 100),
 platform_fee_percentage REAL NOT NULL DEFAULT 0 CHECK(platform_fee_percentage BETWEEN 0 AND 100),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),
 updated_by TEXT REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(min_duration_days<=max_duration_days)
);

-- Reservations keep wallet and external payment holds traceable and refundable.
CREATE TABLE ad_budget_reservations(
 id TEXT PRIMARY KEY,
 campaign_id TEXT NOT NULL REFERENCES ad_campaigns(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 source TEXT NOT NULL CHECK(source IN('wallet','flutterwave','admin_credit')),
 currency TEXT NOT NULL,
 amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
 status TEXT NOT NULL DEFAULT 'reserved' CHECK(status IN('reserved','partially_released','released','refunded','settled','failed')),
 payment_id TEXT REFERENCES payments(id),
 reserve_ledger_id TEXT REFERENCES wallet_ledger(id),
 release_ledger_id TEXT REFERENCES wallet_ledger(id),
 provider_reference TEXT,
 idempotency_key TEXT NOT NULL UNIQUE,
 metadata_json TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ad_reservations_campaign_idx ON ad_budget_reservations(campaign_id,status);
CREATE INDEX ad_reservations_user_idx ON ad_budget_reservations(user_id,created_at DESC);

-- Per-viewer daily counters are updated atomically by the ad-delivery endpoint.
CREATE TABLE ad_delivery_daily(
 ad_id TEXT NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 delivery_date TEXT NOT NULL,
 impressions INTEGER NOT NULL DEFAULT 0 CHECK(impressions>=0),
 clicks INTEGER NOT NULL DEFAULT 0 CHECK(clicks>=0),
 last_impression_at TEXT,
 PRIMARY KEY(ad_id,user_id,delivery_date)
);
CREATE INDEX ad_delivery_user_day_idx ON ad_delivery_daily(user_id,delivery_date);

-- Dismissals are durable and excluded from future delivery to that viewer.
CREATE TABLE ad_dismissals(
 ad_id TEXT NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reason TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(ad_id,user_id)
);

-- Event idempotency and billing metadata support fraud filtering and reconciliation.
ALTER TABLE ad_events ADD COLUMN request_key TEXT;
ALTER TABLE ad_events ADD COLUMN placement TEXT;
ALTER TABLE ad_events ADD COLUMN billed_minor INTEGER NOT NULL DEFAULT 0 CHECK(billed_minor>=0);
ALTER TABLE ad_events ADD COLUMN invalid_reason TEXT;
CREATE UNIQUE INDEX ad_events_request_key_unique ON ad_events(request_key) WHERE request_key IS NOT NULL;
CREATE INDEX ad_events_valid_reporting_idx ON ad_events(ad_id,event_type,valid,created_at);

-- Append-only revenue detail for admin earnings and reconciliation. One row per monetized source event.
CREATE TABLE platform_revenue_entries(
 id TEXT PRIMARY KEY,
 revenue_type TEXT NOT NULL,
 source_user_id TEXT REFERENCES users(id),
 recipient_user_id TEXT REFERENCES users(id),
 currency TEXT NOT NULL,
 gross_minor INTEGER NOT NULL CHECK(gross_minor>=0),
 platform_cut_minor INTEGER NOT NULL CHECK(platform_cut_minor>=0),
 creator_share_minor INTEGER NOT NULL CHECK(creator_share_minor>=0),
 gateway_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK(gateway_fee_minor>=0),
 applied_percentage REAL NOT NULL CHECK(applied_percentage BETWEEN 0 AND 100),
 reference_type TEXT NOT NULL,
 reference_id TEXT NOT NULL,
 wallet_ledger_id TEXT REFERENCES wallet_ledger(id),
 idempotency_key TEXT NOT NULL UNIQUE,
 metadata_json TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(platform_cut_minor+creator_share_minor<=gross_minor)
);
CREATE INDEX platform_revenue_date_idx ON platform_revenue_entries(created_at DESC,revenue_type,currency);
CREATE INDEX platform_revenue_recipient_idx ON platform_revenue_entries(recipient_user_id,created_at DESC);

-- Revenue history is immutable; corrections must be compensating entries.
CREATE TRIGGER platform_revenue_entries_no_update
BEFORE UPDATE ON platform_revenue_entries
BEGIN
 SELECT RAISE(ABORT,'Revenue entries are immutable');
END;
CREATE TRIGGER platform_revenue_entries_no_delete
BEFORE DELETE ON platform_revenue_entries
BEGIN
 SELECT RAISE(ABORT,'Revenue entries are immutable');
END;

-- Campaign moderation and admin credit/refund actions are auditable.
CREATE TABLE ad_campaign_audit(
 id TEXT PRIMARY KEY,
 campaign_id TEXT NOT NULL REFERENCES ad_campaigns(id),
 actor_id TEXT NOT NULL REFERENCES users(id),
 action TEXT NOT NULL,
 before_json TEXT,
 after_json TEXT,
 reason TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ad_campaign_audit_campaign_idx ON ad_campaign_audit(campaign_id,created_at DESC);

CREATE TABLE ad_admin_adjustments(
 id TEXT PRIMARY KEY,
 campaign_id TEXT REFERENCES ad_campaigns(id),
 advertiser_id TEXT NOT NULL REFERENCES users(id),
 admin_id TEXT NOT NULL REFERENCES users(id),
 adjustment_type TEXT NOT NULL CHECK(adjustment_type IN('credit','refund','chargeback','correction')),
 amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
 currency TEXT NOT NULL,
 reason TEXT NOT NULL,
 ledger_id TEXT REFERENCES wallet_ledger(id),
 idempotency_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
