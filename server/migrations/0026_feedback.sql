-- Player feedback from the in-game panel (server/feedback.js): the text, the kind the player picked, and the context the
-- client attached (build, tier, GPU, device, state, place) as JSON. account_id and ip_hash carry the per-sender rate
-- limit. sent_at is set once the Discord webhook took the row; tries counts failed attempts the cron retries.
CREATE TABLE feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  account_id TEXT NOT NULL,
  ip_hash TEXT,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  ctx TEXT NOT NULL,
  sent_at INTEGER,
  tries INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX feedback_account ON feedback (account_id, at);
CREATE INDEX feedback_ip ON feedback (ip_hash, at) WHERE ip_hash IS NOT NULL;
CREATE INDEX feedback_unsent ON feedback (at) WHERE sent_at IS NULL;
