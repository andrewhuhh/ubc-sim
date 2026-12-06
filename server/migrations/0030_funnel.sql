-- Inbound and first-day funnel (server/funnel.js, FUNNEL in src/net/protocol.js). No IP, name or text is kept.
-- inbound: one row per account made from here on, written by the POST /api/session that made it. ref is the referring
-- site's host only; utm_* the page's utm tags; link 'invite' (?near) or 'room' (?room); app the in-app browser; dev
-- desktop, phone or tablet; tier the graphics tier at first play; peers the most players in sight in the first minutes;
-- near_on 1 when the inviter of an invite link was in sight; device a hash of the browser's device id; prior the earlier
-- account last seen on that device id; quit the last state the first page session was in when it was hidden or closed.
CREATE TABLE inbound (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  ref TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  link TEXT,
  app TEXT,
  dev TEXT,
  tier TEXT,
  peers INTEGER,
  near_on INTEGER,
  device TEXT,
  prior TEXT,
  quit TEXT,
  quit_at INTEGER
);
CREATE INDEX inbound_created ON inbound(created_at);
CREATE INDEX inbound_device ON inbound(device) WHERE device IS NOT NULL;

-- The first time an account reached each milestone (FUNNEL.steps, 'act:<kind>'), dated by the server. s is the page
-- session it happened in (1 for the one that made the account, 0 when the server saw it, such as a new friend).
CREATE TABLE milestones (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  at INTEGER NOT NULL,
  s INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (account_id, key)
) WITHOUT ROWID;

-- Days after sign-up (1 to FUNNEL.days) on which the account started a session, for day-1, day-7 and day-30 returns.
CREATE TABLE seen (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day INTEGER NOT NULL,
  PRIMARY KEY (account_id, day)
) WITHOUT ROWID;

-- A new guest looks up the earlier account on its device id.
CREATE INDEX sessions_device ON sessions(device) WHERE device IS NOT NULL;
