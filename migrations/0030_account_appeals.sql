-- Account appeal workflow for suspended or soft-removed accounts.
CREATE TABLE account_appeals(
 id TEXT PRIMARY KEY,
 user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
 email TEXT NOT NULL,
 username TEXT NOT NULL,
 message TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN('open','approved','rejected')),
 reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 reviewed_at TEXT,
 review_reason TEXT,
 identity_verified INTEGER NOT NULL DEFAULT 0 CHECK(identity_verified IN(0,1)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX account_appeals_status_created_idx ON account_appeals(status,created_at DESC);
CREATE INDEX account_appeals_user_created_idx ON account_appeals(user_id,created_at DESC);
INSERT INTO schema_migrations(migration_name) VALUES('0030_account_appeals.sql');
