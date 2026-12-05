-- Long frames reported by sampled game sessions (server/perf.js): one row per frame of 200 ms or more, with the
-- script the browser blamed, what the player was doing and the build and quality tier. No account, IP or user agent:
-- only a coarse device kind. Rows older than 30 days are pruned on insert.
CREATE TABLE frame_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  sha TEXT NOT NULL,
  tier TEXT NOT NULL,
  dev TEXT NOT NULL,
  ms INTEGER NOT NULL,
  block INTEGER NOT NULL,
  script TEXT NOT NULL,
  fn TEXT NOT NULL,
  inv TEXT NOT NULL,
  state TEXT NOT NULL,
  t INTEGER NOT NULL
);
CREATE INDEX frame_reports_at ON frame_reports (at);
