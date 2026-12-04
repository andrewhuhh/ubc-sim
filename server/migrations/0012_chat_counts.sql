-- Room chat volume per region and hour (server/region.js), for moderation. Counts only: no message text is stored.
CREATE TABLE chat_counts (
  room TEXT NOT NULL,
  hour INTEGER NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0,
  dropped INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (room, hour)
);
