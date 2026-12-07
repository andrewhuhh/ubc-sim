-- Ball fight stats (server/fight.js), numbers only. Written in one batch per room and hour by the region, never per throw.
-- fight_hours: one row per room, hour and zone (fightzones.js id). joins counts fights joined; players the distinct
-- accounts that joined; throws balls thrown; swings melee swings; hits hits landed; kos knockouts; peak the most fighters
-- in the zone at once; longest the longest single session in ms (sessions count in the hour they ended).
CREATE TABLE fight_hours (
  room TEXT NOT NULL,
  hour INTEGER NOT NULL,
  zone TEXT NOT NULL,
  joins INTEGER NOT NULL DEFAULT 0,
  players INTEGER NOT NULL DEFAULT 0,
  throws INTEGER NOT NULL DEFAULT 0,
  swings INTEGER NOT NULL DEFAULT 0,
  hits INTEGER NOT NULL DEFAULT 0,
  kos INTEGER NOT NULL DEFAULT 0,
  peak INTEGER NOT NULL DEFAULT 0,
  longest INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (room, hour, zone)
) WITHOUT ROWID;
CREATE INDEX fight_hours_hour ON fight_hours(hour);

-- fight_players: each account's lifetime totals per zone (sum over zones for the account's totals). ms is time spent
-- in fights; kos knockouts dealt, downs knockouts taken.
CREATE TABLE fight_players (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  zone TEXT NOT NULL,
  joins INTEGER NOT NULL DEFAULT 0,
  throws INTEGER NOT NULL DEFAULT 0,
  swings INTEGER NOT NULL DEFAULT 0,
  hits INTEGER NOT NULL DEFAULT 0,
  kos INTEGER NOT NULL DEFAULT 0,
  downs INTEGER NOT NULL DEFAULT 0,
  ms INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id, zone)
) WITHOUT ROWID;
