-- Admin-managed house ad placement and scheduling.
CREATE TABLE house_ad_settings(
 ad_id TEXT PRIMARY KEY REFERENCES ads(id) ON DELETE CASCADE,
 placements_json TEXT NOT NULL DEFAULT '["home_feed"]',
 targeting_json TEXT NOT NULL DEFAULT '{"country":"NG","audience":"broad"}',
 frequency_cap INTEGER NOT NULL DEFAULT 3 CHECK(frequency_cap BETWEEN 1 AND 100),
 daily_cap INTEGER CHECK(daily_cap IS NULL OR daily_cap>=0),
 start_at TEXT,
 end_at TEXT,
 updated_by TEXT NOT NULL REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(end_at IS NULL OR start_at IS NULL OR end_at>start_at)
);
CREATE INDEX house_ads_schedule_idx ON house_ad_settings(start_at,end_at,frequency_cap);
