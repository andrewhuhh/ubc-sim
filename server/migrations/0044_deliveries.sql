-- Courier jobs (server/courier.js, activities/courier/courierdata.js): one row per job an account took. job is the board
-- slot it came from ('<window>.<tier>.<i>'), so a slot is taken once. state: taken, picked, done (on time), late,
-- expired (too late, or never picked up) or dropped (cancelled). pay is the cents granted; day the Vancouver date taken.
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
  state TEXT NOT NULL,
  pay INTEGER NOT NULL DEFAULT 0,
  day TEXT NOT NULL,
  PRIMARY KEY (account_id, job)
) WITHOUT ROWID;
CREATE INDEX deliveries_open ON deliveries(account_id, state) WHERE state IN ('taken', 'picked');
CREATE INDEX deliveries_day ON deliveries(day, account_id);
