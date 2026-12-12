-- Make ad event retries idempotent per signed-in account.
CREATE UNIQUE INDEX IF NOT EXISTS ad_events_user_request_key_unique
ON ad_events(user_id,request_key)
WHERE user_id IS NOT NULL AND request_key IS NOT NULL;
