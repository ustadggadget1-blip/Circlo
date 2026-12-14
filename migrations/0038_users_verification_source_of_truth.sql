-- Move verification badge state to users as the single source of truth.
-- profiles.verified remains the separate email-verification flag.
ALTER TABLE users ADD COLUMN verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0,1));
ALTER TABLE users ADD COLUMN verified_until TEXT;
ALTER TABLE users ADD COLUMN verified_source TEXT CHECK (verified_source IS NULL OR verified_source IN ('paid_subscription','admin_grant'));
ALTER TABLE users ADD COLUMN verified_granted_by TEXT REFERENCES users(id);
ALTER TABLE users ADD COLUMN verified_grant_reason TEXT;

-- Preserve existing badge grants while moving them out of profile data.
UPDATE users
SET verified = CASE
  WHEN EXISTS (
    SELECT 1 FROM profiles p
    WHERE p.user_id = users.id
      AND p.verification_badge IN ('normal','paid')
      AND (p.verification_expires_at IS NULL OR datetime(p.verification_expires_at) > CURRENT_TIMESTAMP)
  ) THEN 1 ELSE 0 END,
  verified_until = (
    SELECT p.verification_expires_at FROM profiles p WHERE p.user_id = users.id
  ),
  verified_source = (
    SELECT CASE p.verification_badge WHEN 'paid' THEN 'paid_subscription' WHEN 'normal' THEN 'admin_grant' ELSE NULL END
    FROM profiles p WHERE p.user_id = users.id
  )
WHERE EXISTS (SELECT 1 FROM profiles p WHERE p.user_id = users.id);

CREATE INDEX IF NOT EXISTS users_verified_until_idx ON users(verified, verified_until);
CREATE INDEX IF NOT EXISTS users_verified_grantor_idx ON users(verified_granted_by);

INSERT INTO schema_migrations(migration_name)
VALUES ('0038_users_verification_source_of_truth.sql');