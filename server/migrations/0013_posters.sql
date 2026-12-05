-- Player posters (server/posters.js). The image is a small WebP kept in the row until the poster expires, is taken
-- down or removed, when it is cleared. status: live, hidden (reported, pending review), down (taken down by its owner),
-- removed (by review). Rows stay after that so per-day limits and reports keep counting.
CREATE TABLE posters (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  tx INTEGER NOT NULL,
  tz INTEGER NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  z REAL NOT NULL,
  nx REAL NOT NULL,
  ny REAL NOT NULL,
  nz REAL NOT NULL,
  spin REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'live',
  reports INTEGER NOT NULL DEFAULT 0,
  mime TEXT NOT NULL DEFAULT 'image/webp',
  image BLOB,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX posters_tile ON posters(tx, tz, expires_at);
CREATE INDEX posters_account ON posters(account_id, created_at);
CREATE INDEX posters_review ON posters(reports, status);
CREATE INDEX posters_expiry ON posters(expires_at) WHERE image IS NOT NULL;

-- One row per account that reported a poster, so a report counts once.
CREATE TABLE poster_reports (
  poster_id TEXT NOT NULL REFERENCES posters(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  PRIMARY KEY (poster_id, account_id)
);
