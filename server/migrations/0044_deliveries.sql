-- Courier jobs (server/courier.js, activities/courier/courierdata.js): one row per job an account took. job is the board
-- slot it came from ('<window>.<tier>.<i>'), so a slot is taken once. state: taken, picked, done (on time), late,
-- expired (too late, or never picked up) or dropped (cancelled). An account has at most one taken or picked job. room and
-- conn are the region room and connection (tid) the pickup was placed in; bus the account's bus fares counter then.
-- pay is the cents owed at the drop (listed pay and tip, before the meter), paid what grantOnce credited (NULL until it
-- has, so a payout lost to save contention is retried); flagged is set once the job logged a too-fast anomaly. day is
-- the Vancouver date taken.
CREATE TABLE deliveries (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  job TEXT NOT NULL,
  tier TEXT NOT NULL,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  dist INTEGER NOT NULL,
  took_at INTEGER NOT NULL,
  picked_at INTEGER,
  done_at INTEGER,
  room TEXT,
  conn TEXT,
  bus INTEGER,
  state TEXT NOT NULL,
  pay INTEGER NOT NULL DEFAULT 0,
  paid INTEGER,
  flagged INTEGER NOT NULL DEFAULT 0,
  day TEXT NOT NULL,
  PRIMARY KEY (account_id, job)
) WITHOUT ROWID;
CREATE UNIQUE INDEX deliveries_one_open ON deliveries(account_id) WHERE state IN ('taken', 'picked');
CREATE INDEX deliveries_day ON deliveries(day, account_id);
CREATE INDEX deliveries_unpaid ON deliveries(account_id) WHERE paid IS NULL AND state IN ('done', 'late');
