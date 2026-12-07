-- Rare sky events staff force (POST /api/admin/sky, server/sky.js) on top of the seeded schedule (core/gametime.js):
-- one row per forced window, kind `id` (a core/skydata.js SKY.events key) from `start` to `end` (ms). Ending one early
-- moves its end. actor is 'key' (ADMIN_KEY) or the admin's account id.
CREATE TABLE sky_events (
  id TEXT NOT NULL,
  start INTEGER NOT NULL,
  end INTEGER NOT NULL,
  actor TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (id, start)
);
CREATE INDEX sky_events_end ON sky_events (end);
