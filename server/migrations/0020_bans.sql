-- Player bans (server/bans.js). A ban names an account (every visitor has one, guest or signed in), the session it
-- was issued from and a salted hash of that session's IP, which only refuses new guest accounts for BAN.ipDays.
-- expires_at NULL is permanent; lifted_at is set by an unban. Rows stay for the record.
CREATE TABLE bans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  session_hash TEXT,
  ip_hash TEXT,
  reason TEXT NOT NULL DEFAULT '',
  issued_at INTEGER NOT NULL,
  expires_at INTEGER,
  lifted_at INTEGER
);
CREATE INDEX bans_account ON bans(account_id, lifted_at);
CREATE INDEX bans_ip ON bans(ip_hash, issued_at) WHERE ip_hash IS NOT NULL;

-- The salted IP hash each session was last issued from, so a ban can carry it.
ALTER TABLE sessions ADD COLUMN ip_hash TEXT;
