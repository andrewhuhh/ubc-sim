-- Server tops, the weekly newsletter (server/tops.js). newsletter: one frozen snapshot per week (its local start date,
-- net/topsclock.js) and kind: the numbered 'issue' the cron publishes at the week's end, the midweek 'tally', and the
-- 'live' view rebuilt at most every TOPS.liveMs. body is the snapshot's JSON (sections of names and values only).
CREATE TABLE newsletter (
  week TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('issue', 'tally', 'live')),
  n INTEGER,
  body TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (week, kind)
) WITHOUT ROWID;
CREATE UNIQUE INDEX newsletter_n ON newsletter(n) WHERE n IS NOT NULL;

-- Each account's lifetime catch count (player_stats 'zone:*') when a week started, so a week's catches are the
-- difference. The row with account_id '' marks the week as started. Weeks before the last two are dropped.
CREATE TABLE tops_marks (
  week TEXT NOT NULL,
  account_id TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (week, account_id)
) WITHOUT ROWID;

-- The all-time records whose breaking goes to room news: 'rich' (worth_peak, cents) and 'fish' (the biggest catch, kg).
CREATE TABLE tops_records (
  kind TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  v REAL NOT NULL,
  item TEXT,
  at INTEGER NOT NULL
);

-- A player's choice to stay off every board (POST /api/newsletter/me).
ALTER TABLE accounts ADD COLUMN tops_hidden INTEGER NOT NULL DEFAULT 0;

CREATE INDEX saves_worth ON saves(worth);
CREATE INDEX saves_worth_peak ON saves(worth_peak);
CREATE INDEX table_moves_at ON table_moves(at);
CREATE INDEX race_records_at ON race_records(at);
