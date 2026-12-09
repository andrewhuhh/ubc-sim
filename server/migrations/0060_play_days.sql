-- Play by day (server/standing.js markDays, raised by the Region beside accounts.played_at). One row per account and
-- day it was in play: day is the digest day (days since 1970-01-01 on Vancouver standard time, UTC-8 all year), visits
-- how many visits began that day (an in-play hello at least 30 minutes after the account was last in play), ms the time
-- its sockets stayed in play, credited every five minutes and when a socket closes. Nothing else is kept.
CREATE TABLE play_days (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day INTEGER NOT NULL,
  visits INTEGER NOT NULL DEFAULT 0,
  ms INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id, day)
) WITHOUT ROWID;
CREATE INDEX play_days_day ON play_days(day);
-- os: the arrival's operating system, coarse (ios, android, windows, mac, linux, chromeos, other), read by the Worker
-- from the session request's user agent, which is not kept. An iPad that asks for the desktop site reads as mac.
ALTER TABLE inbound ADD COLUMN os TEXT;
