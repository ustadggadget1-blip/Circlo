ALTER TABLE groups ADD COLUMN topic TEXT;
ALTER TABLE groups ADD COLUMN location_label TEXT;
ALTER TABLE groups ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE groups ADD COLUMN rules_json TEXT NOT NULL DEFAULT '[]';

CREATE TABLE group_invites(
 id TEXT PRIMARY KEY,
 group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
 inviter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 invitee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','accepted','declined','cancelled')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 responded_at TEXT,
 UNIQUE(group_id,invitee_id)
);
CREATE INDEX group_invites_inbox_idx ON group_invites(invitee_id,status,created_at DESC);
CREATE INDEX group_invites_group_idx ON group_invites(group_id,status,created_at DESC);
