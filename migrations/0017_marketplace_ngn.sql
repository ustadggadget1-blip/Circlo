-- Marketplace listings are denominated in NGN for new posts.
-- Existing USD listings and their pending orders retain their recorded currency.
DROP TRIGGER IF EXISTS marketplace_listings_usd_insert;
DROP TRIGGER IF EXISTS marketplace_listings_usd_update;
DROP TRIGGER IF EXISTS marketplace_orders_usd_insert;
DROP TRIGGER IF EXISTS marketplace_orders_usd_update;

CREATE TRIGGER marketplace_listings_currency_insert BEFORE INSERT ON marketplace_listings
WHEN NEW.currency NOT IN ('USD','NGN')
BEGIN SELECT RAISE(ABORT,'Marketplace currency must be USD or NGN'); END;
CREATE TRIGGER marketplace_listings_currency_update BEFORE UPDATE OF currency ON marketplace_listings
WHEN NEW.currency NOT IN ('USD','NGN')
BEGIN SELECT RAISE(ABORT,'Marketplace currency must be USD or NGN'); END;
CREATE TRIGGER marketplace_orders_currency_insert BEFORE INSERT ON marketplace_orders
WHEN NEW.currency NOT IN ('USD','NGN')
BEGIN SELECT RAISE(ABORT,'Marketplace order currency must be USD or NGN'); END;
CREATE TRIGGER marketplace_orders_currency_update BEFORE UPDATE OF currency ON marketplace_orders
WHEN NEW.currency NOT IN ('USD','NGN')
BEGIN SELECT RAISE(ABORT,'Marketplace order currency must be USD or NGN'); END;
