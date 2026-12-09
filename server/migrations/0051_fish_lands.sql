-- Fishing land telemetry (server/fishstats.js, tools/fishstats.mjs): one row per land of a graded species on POST
-- /api/econ, won, lost or snapped, kept FISH_STATS.keepDays. No account: player is a hash of the account salted with
-- the day (UTC), so averages per player work within a day without naming anyone. won 0 rows carry only the hook and
-- the bite window (s) when the fish was hooked. A won row carries the grade, its parts h, f, r (0-1) and score s
-- (fishloot.js gradeParts) and their inputs: hook and win (s), fight (share in the bar), snaps, slack, miss (a
-- Fabled's missed coils), reel and par (s).
CREATE TABLE fish_lands (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  player TEXT,
  fish TEXT NOT NULL,
  tier INTEGER NOT NULL,
  rod TEXT,
  won INTEGER NOT NULL,
  grade INTEGER,
  h REAL,
  f REAL,
  r REAL,
  s REAL,
  hook REAL,
  win REAL,
  fight REAL,
  snaps INTEGER,
  slack INTEGER,
  miss INTEGER,
  reel REAL,
  par REAL
);
CREATE INDEX fish_lands_at ON fish_lands(at);
