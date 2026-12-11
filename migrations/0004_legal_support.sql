-- Circlo legal center, consent history, support and privacy controls.
ALTER TABLE profiles ADD COLUMN accepted_terms_version INTEGER;
ALTER TABLE profiles ADD COLUMN accepted_privacy_version INTEGER;

CREATE TABLE policy_versions(
  id TEXT PRIMARY KEY,
  document_key TEXT NOT NULL CHECK(document_key IN('terms','privacy','community-standards','cookies','ads-policy','monetization-terms','refund-policy')),
  version INTEGER NOT NULL CHECK(version>0),
  effective_date TEXT NOT NULL,
  title TEXT NOT NULL,
  content_json TEXT NOT NULL,
  published_by TEXT REFERENCES users(id),
  published_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(document_key,version)
);
CREATE INDEX policy_versions_current_idx ON policy_versions(document_key,version DESC);

CREATE TABLE policy_acceptances(
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_key TEXT NOT NULL,
  version INTEGER NOT NULL,
  accepted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ip_address TEXT,
  user_agent TEXT,
  UNIQUE(user_id,document_key,version),
  FOREIGN KEY(document_key,version) REFERENCES policy_versions(document_key,version)
);
CREATE INDEX policy_acceptances_user_idx ON policy_acceptances(user_id,document_key,accepted_at DESC);

CREATE TABLE support_tickets(
  id TEXT PRIMARY KEY,
  reference_number INTEGER NOT NULL UNIQUE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  requester_name TEXT NOT NULL,
  requester_email TEXT NOT NULL,
  topic TEXT NOT NULL CHECK(topic IN('Account','Payments and coins','Report a problem','Ads','Creator programme','Legal request','Other')),
  message TEXT NOT NULL,
  attachment_key TEXT,
  status TEXT NOT NULL DEFAULT 'New' CHECK(status IN('New','In progress','Resolved')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX support_tickets_status_idx ON support_tickets(status,created_at DESC);
CREATE INDEX support_tickets_user_idx ON support_tickets(user_id,created_at DESC);

CREATE TABLE support_ticket_messages(
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  author_type TEXT NOT NULL CHECK(author_type IN('user','admin','internal')),
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX support_ticket_messages_ticket_idx ON support_ticket_messages(ticket_id,created_at);

CREATE TABLE data_export_requests(
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN('queued','ready','failed')),
  object_key TEXT,
  requested_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  expires_at TEXT
);
CREATE INDEX data_export_user_idx ON data_export_requests(user_id,requested_at DESC);

INSERT INTO platform_settings(setting_key,setting_value) VALUES('support_email','adminsecurebank73@gmail.com')
ON CONFLICT(setting_key) DO NOTHING;
INSERT INTO schema_migrations(migration_name) VALUES('0004_legal_support.sql');
