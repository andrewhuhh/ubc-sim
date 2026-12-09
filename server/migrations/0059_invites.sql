-- Invite links (server/invite.js, INVITE in src/net/protocol.js). No IP or text is kept.
-- invites: one row per link token a player was given. A token lives INVITE.ttl from created_at; a player's expired rows
-- go when they get a new one, and all of them when they ask for a fresh link (the old link stops working).
CREATE TABLE invites (
  token TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX invites_account ON invites(account_id, created_at);
-- invite_arrivals: an account created on a live token, the only account the landing tells where the inviter is, once;
-- landed_at is when it was told.
CREATE TABLE invite_arrivals (
  account_id TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  landed_at INTEGER
);
-- invite_asks: each landing lookup ('look') and new token ('new') per account within INVITE.asks, for the rate limit.
CREATE TABLE invite_asks (
  account_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX invite_asks_account ON invite_asks(account_id, kind, at);
