-- Circlo uses USD globally. Monetary values are integer cents (100 = $1.00).
-- Production audit before this migration: the only wallet was COIN with a zero balance;
-- ledger, listings, orders, campaigns, reservations and revenue entries had no rows.
UPDATE wallets SET currency='USD' WHERE currency<>'USD';
UPDATE wallet_ledger SET currency='USD' WHERE currency<>'USD';
UPDATE marketplace_listings SET currency='USD' WHERE currency<>'USD';
UPDATE marketplace_orders SET currency='USD' WHERE currency<>'USD';
UPDATE ad_campaigns SET currency='USD' WHERE currency<>'USD';
UPDATE ad_budget_reservations SET currency='USD' WHERE currency<>'USD';
UPDATE ad_pricing_settings SET currency='USD' WHERE currency<>'USD';
UPDATE platform_revenue_entries SET currency='USD' WHERE currency<>'USD';
UPDATE ad_admin_adjustments SET currency='USD' WHERE currency<>'USD';
UPDATE coin_packages SET currency='USD' WHERE currency<>'USD';
UPDATE creator_subscriptions SET currency='USD' WHERE currency<>'USD';
UPDATE payments SET currency='USD' WHERE currency<>'USD';

-- Enforce the single platform currency at the database boundary.
CREATE TRIGGER wallets_usd_insert BEFORE INSERT ON wallets
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Circlo wallet currency must be USD'); END;
CREATE TRIGGER wallets_usd_update BEFORE UPDATE OF currency ON wallets
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Circlo wallet currency must be USD'); END;
CREATE TRIGGER wallet_ledger_usd_insert BEFORE INSERT ON wallet_ledger
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Circlo transaction currency must be USD'); END;
CREATE TRIGGER wallet_ledger_usd_update BEFORE UPDATE OF currency ON wallet_ledger
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Circlo transaction currency must be USD'); END;
CREATE TRIGGER marketplace_listings_usd_insert BEFORE INSERT ON marketplace_listings
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Marketplace prices must be USD'); END;
CREATE TRIGGER marketplace_listings_usd_update BEFORE UPDATE OF currency ON marketplace_listings
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Marketplace prices must be USD'); END;
CREATE TRIGGER marketplace_orders_usd_insert BEFORE INSERT ON marketplace_orders
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Marketplace orders must be USD'); END;
CREATE TRIGGER marketplace_orders_usd_update BEFORE UPDATE OF currency ON marketplace_orders
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Marketplace orders must be USD'); END;
CREATE TRIGGER ad_campaigns_usd_insert BEFORE INSERT ON ad_campaigns
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Ad campaign currency must be USD'); END;
CREATE TRIGGER ad_campaigns_usd_update BEFORE UPDATE OF currency ON ad_campaigns
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Ad campaign currency must be USD'); END;
CREATE TRIGGER ad_reservations_usd_insert BEFORE INSERT ON ad_budget_reservations
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Ad reservation currency must be USD'); END;
CREATE TRIGGER ad_reservations_usd_update BEFORE UPDATE OF currency ON ad_budget_reservations
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Ad reservation currency must be USD'); END;
CREATE TRIGGER ad_pricing_usd_insert BEFORE INSERT ON ad_pricing_settings
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Ad pricing currency must be USD'); END;
CREATE TRIGGER ad_pricing_usd_update BEFORE UPDATE OF currency ON ad_pricing_settings
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Ad pricing currency must be USD'); END;
CREATE TRIGGER platform_revenue_usd_insert BEFORE INSERT ON platform_revenue_entries
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Platform revenue currency must be USD'); END;
CREATE TRIGGER platform_revenue_usd_update BEFORE UPDATE OF currency ON platform_revenue_entries
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Platform revenue currency must be USD'); END;
CREATE TRIGGER ad_adjustments_usd_insert BEFORE INSERT ON ad_admin_adjustments
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Ad adjustment currency must be USD'); END;
CREATE TRIGGER ad_adjustments_usd_update BEFORE UPDATE OF currency ON ad_admin_adjustments
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Ad adjustment currency must be USD'); END;
CREATE TRIGGER coin_packages_usd_insert BEFORE INSERT ON coin_packages
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Package price currency must be USD'); END;
CREATE TRIGGER coin_packages_usd_update BEFORE UPDATE OF currency ON coin_packages
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Package price currency must be USD'); END;
CREATE TRIGGER creator_subscriptions_usd_insert BEFORE INSERT ON creator_subscriptions
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Subscription price currency must be USD'); END;
CREATE TRIGGER creator_subscriptions_usd_update BEFORE UPDATE OF currency ON creator_subscriptions
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Subscription price currency must be USD'); END;
CREATE TRIGGER payments_usd_insert BEFORE INSERT ON payments
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Payment currency must be USD'); END;
CREATE TRIGGER payments_usd_update BEFORE UPDATE OF currency ON payments
WHEN NEW.currency<>'USD' BEGIN SELECT RAISE(ABORT,'Payment currency must be USD'); END;
