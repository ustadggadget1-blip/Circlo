-- Separate platform verification badges from email verification.
ALTER TABLE profiles ADD COLUMN verification_badge TEXT NOT NULL DEFAULT 'none'
  CHECK(verification_badge IN ('none','normal','paid'));
ALTER TABLE profiles ADD COLUMN verification_badge_color TEXT NOT NULL DEFAULT '#3897f0'
  CHECK(length(verification_badge_color)=7 AND substr(verification_badge_color,1,1)='#');
INSERT INTO schema_migrations(migration_name) VALUES('0018_profile_verification_badges.sql');
