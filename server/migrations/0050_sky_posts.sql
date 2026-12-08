-- Sky-event forecasts posted to Discord (server/skycast.js): one row per scheduled window (kind `id`, a core/skydata.js
-- SKY.events key, and its `start`, ms) and step ('soon', the heads-up, or 'live'), sent (sent_at) or tried (tries)
-- while Discord refused it.
CREATE TABLE sky_posts (
  id TEXT NOT NULL,
  start INTEGER NOT NULL,
  step TEXT NOT NULL CHECK (step IN ('soon', 'live')),
  sent_at INTEGER,
  tries INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (id, start, step)
) WITHOUT ROWID;
