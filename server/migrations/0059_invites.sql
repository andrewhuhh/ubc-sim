-- Invite links (server/invite.js, INVITE in src/net/protocol.js). One row per link token a player was given; a token
-- lives INVITE.ttl from created_at and a player's expired rows go when they get a new one. No IP or text is kept.
CREATE TABLE invites (
  token TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX invites_account ON invites(account_id, created_at);
