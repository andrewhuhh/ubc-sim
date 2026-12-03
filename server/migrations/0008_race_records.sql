CREATE TABLE race_records (
  route TEXT NOT NULL,
  version TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  ms INTEGER NOT NULL CHECK (ms > 0),
  finished_at INTEGER NOT NULL,
  session TEXT NOT NULL,
  PRIMARY KEY (route, version, account_id)
);
CREATE INDEX race_records_board ON race_records(route, version, ms, finished_at);
