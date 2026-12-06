-- Lifetime player counters for the profile's Stats (server/stats.js), one row per account and stat, raised where the
-- server learns the event: catches landed per spot ('zone:<id>') and per rod ('rod:<id>', 'rod:starter') by POST
-- /api/econ; races entered ('race'), with two or more racers ('race:vs') and won ('race:win') by the Race object; each
-- casino game's rounds ('cas:<game>:n'), wins ('cas:<game>:w'), net cents ('cas:<game>:net') and best net win
-- ('cas:<game>:best', kept as a maximum) by the Casino object's settle; web-sling metres ('sling') reported over the
-- Presence socket and clamped there. Counting starts when this migration is applied.
CREATE TABLE player_stats (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  stat TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id, stat)
);
