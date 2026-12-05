-- The autoban ladder (server/autoban.js). Every chat offence an account commits, with the points it scored: kind is
-- slur, flood, dup, chat_evasion, name_evasion or report (by_id the reporter, points 0: reports count per distinct
-- reporter). ip_hash is the account's latest session's, for review. cleared_at is set when a moderator reverses a step.
CREATE TABLE offences (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  points REAL NOT NULL,
  by_id TEXT,
  ip_hash TEXT,
  detail TEXT NOT NULL DEFAULT '{}',
  at INTEGER NOT NULL,
  cleared_at INTEGER
);
CREATE INDEX offences_account ON offences(account_id, at);

-- Every automatic step: warn, mute, ban or review (a ban flagged to confirm as permanent). ref_id is the bans row the
-- step wrote. reversed_at is set by tools/mod-admin.mjs reverse, confirmed_at by confirm.
CREATE TABLE mod_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  step INTEGER NOT NULL,
  action TEXT NOT NULL,
  ms INTEGER,
  score REAL NOT NULL,
  reason TEXT NOT NULL,
  ref_id INTEGER,
  at INTEGER NOT NULL,
  reversed_at INTEGER,
  confirmed_at INTEGER
);
CREATE INDEX mod_actions_account ON mod_actions(account_id, at);
