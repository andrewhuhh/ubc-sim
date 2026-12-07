-- Concurrency, daily players, the daily digest and the player-identity answer (server/digest.js, server/region.js).
-- concurrency: one row per room and hour (a residence room counts as 'realm:unit', never its account). mins is the
-- players online in each sampled minute as 'minute:n' pairs, appended when the room writes the same hour twice; peak the
-- most in one minute; sessions the room visits that ended in the hour (residence rooms skipped), social those that had
-- another player in sight; parties the parties formed there.
CREATE TABLE concurrency (
  room TEXT NOT NULL,
  hour INTEGER NOT NULL,
  mins TEXT NOT NULL DEFAULT '',
  peak INTEGER NOT NULL DEFAULT 0,
  sessions INTEGER NOT NULL DEFAULT 0,
  social INTEGER NOT NULL DEFAULT 0,
  parties INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (room, hour)
) WITHOUT ROWID;
CREATE INDEX concurrency_hour ON concurrency(hour);

-- Each digest day (UTC-8) an account started a session on; back is 1 when the account was made before that day.
CREATE TABLE active (
  day INTEGER NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  back INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, account_id)
) WITHOUT ROWID;

-- The digest days posted to Discord (sent_at), or tried (tries) while Discord refused them.
CREATE TABLE digests (
  day INTEGER PRIMARY KEY,
  sent_at INTEGER,
  tries INTEGER NOT NULL DEFAULT 0
);

-- Friendships formed per day for the digest.
CREATE INDEX friends_created ON friends(created_at);

-- The new player's answer to the one identity question (FUNNEL.who): student, alum, incoming, visiting or skip.
ALTER TABLE inbound ADD COLUMN who TEXT;
