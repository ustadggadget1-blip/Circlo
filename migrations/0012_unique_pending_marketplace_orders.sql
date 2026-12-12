-- One buyer can have only one pending order per listing.
-- Existing data was checked for duplicates before this index was added.
CREATE UNIQUE INDEX marketplace_orders_one_pending_per_buyer_listing
ON marketplace_orders(listing_id,buyer_id)
WHERE status='pending';
