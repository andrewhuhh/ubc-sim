-- One-time sign-in links. Only a SHA-256 of the token is stored; used_at makes each link single use.
CREATE TABLE magic_links (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX magic_links_email ON magic_links(email, created_at);
CREATE INDEX magic_links_account ON magic_links(account_id, created_at);
