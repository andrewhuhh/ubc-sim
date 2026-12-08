-- Play samples from a quarter of game sessions (server/play.js, src/core/playsample.js): one row per minute of play with
-- the frame-time distribution, CPU work, GPU time, triangles and draw calls, what the player mostly did, where (outdoors or
-- an interior's building id) and a coarse crowd bucket, plus the build, quality tier and coarse GPU family. No account, IP
-- or user agent: only a coarse device kind. Rows older than 30 days are pruned on insert.
CREATE TABLE play_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  sha TEXT NOT NULL,
  tier TEXT NOT NULL,
  lean INTEGER NOT NULL,
  dev TEXT NOT NULL,
  gpu TEXT NOT NULL,
  frames INTEGER NOT NULL,
  wall INTEGER NOT NULL,
  ft50 REAL NOT NULL,
  ft95 REAL NOT NULL,
  ftmax REAL NOT NULL,
  over33 INTEGER NOT NULL,
  over50 INTEGER NOT NULL,
  over100 INTEGER NOT NULL,
  work INTEGER NOT NULL,
  gpu50 REAL,
  tris50 INTEGER NOT NULL,
  tris95 INTEGER NOT NULL,
  calls50 INTEGER NOT NULL,
  calls95 INTEGER NOT NULL,
  programs INTEGER NOT NULL,
  textures INTEGER NOT NULL,
  geometries INTEGER NOT NULL,
  state TEXT NOT NULL,
  loc TEXT NOT NULL,
  crowd TEXT NOT NULL
);
CREATE INDEX play_samples_at ON play_samples (at);
