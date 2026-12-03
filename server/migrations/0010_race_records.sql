-- Race leaderboards (server/raceboard.js): each account's best finish on a course, per geometry version (a hash of
-- the course's gates, racerules.js course()), so moving a course's gates starts a fresh board. The Race object writes
-- a row at each finish, keeping the faster time; GET /api/race/board reads the top and the caller's place.
CREATE TABLE race_records (
  route TEXT NOT NULL,
  version TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  ms INTEGER NOT NULL CHECK (ms > 0),
  at INTEGER NOT NULL,
  PRIMARY KEY (route, version, account_id)
);
CREATE INDEX race_records_board ON race_records(route, version, ms, at);
