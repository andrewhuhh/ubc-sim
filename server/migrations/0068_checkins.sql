-- The weekly check-in (server/checkin.js): one row per paid visit, written in the same transaction as the save that
-- carries its reward, so a visit is never kept without its reward or paid twice. day is the Vancouver date it was
-- taken on (YYYY-MM-DD), week that week's Sunday, visit its place in the week (1 to 7), reward what it paid as JSON
-- ({ c?, boxes? }). The primary key keeps one visit per account and day.
CREATE TABLE checkins (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  week TEXT NOT NULL,
  visit INTEGER NOT NULL,
  at INTEGER NOT NULL,
  reward TEXT NOT NULL,
  PRIMARY KEY (account_id, day)
) WITHOUT ROWID;
CREATE INDEX checkins_day ON checkins(day);
CREATE UNIQUE INDEX checkins_week ON checkins(account_id, week, visit);
