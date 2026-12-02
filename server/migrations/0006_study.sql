-- Study sessions (server/study.js): one row per account. The running session (active = 1) is the start and length
-- on the server's clock and the last heartbeat; missed is set once a heartbeat gap forfeits the reward. day (Vancouver
-- date) and rewards count the rewarded sessions that day.
CREATE TABLE study (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  started_at INTEGER NOT NULL,
  dur INTEGER NOT NULL,
  beat_at INTEGER NOT NULL,
  missed INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  day TEXT NOT NULL DEFAULT '',
  rewards INTEGER NOT NULL DEFAULT 0
);
