-- Timed events (server/events.js, src/activities/events/eventdata.js).
-- events: admin overrides of the schedule in eventdata.js, written by POST /api/admin/events. A row replaces the data
-- entry with the same id (or adds an event); off = 1 cancels it.
CREATE TABLE events (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  start INTEGER NOT NULL,
  mins INTEGER NOT NULL,
  off INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

-- What the minute cron has done for each event: Discord posts sent ('soon', 'live', 'over', comma-joined), and when its
-- awards were worked out (settled_at, keyed to the start it settled so a moved event settles again).
CREATE TABLE event_state (
  event_id TEXT PRIMARY KEY,
  posted TEXT NOT NULL DEFAULT '',
  start INTEGER,
  settled_at INTEGER
);

-- One row per account that landed a counted catch during an event: its catches and the first one's time.
CREATE TABLE event_entries (
  event_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  catches INTEGER NOT NULL DEFAULT 0,
  first_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, account_id)
) WITHOUT ROWID;

-- The derby board (server/derby.js): each account's heaviest catch per species during the event. The board ranks by
-- kg, then the earlier catch, so the first to land a tie keeps the lead.
CREATE TABLE derby_best (
  event_id TEXT NOT NULL,
  species TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kg REAL NOT NULL,
  shiny INTEGER NOT NULL DEFAULT 0,
  at INTEGER NOT NULL,
  PRIMARY KEY (event_id, species, account_id)
) WITHOUT ROWID;
CREATE INDEX derby_rank ON derby_best(event_id, species, kg DESC, at);

-- Awards worked out when an event settles, one per account and award (item: the backpack item JSON). The cron puts
-- them in the backpack (given_at) a batch at a time.
CREATE TABLE event_awards (
  event_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  award TEXT NOT NULL,
  item TEXT NOT NULL,
  given_at INTEGER,
  PRIMARY KEY (event_id, account_id, award)
) WITHOUT ROWID;
CREATE INDEX event_awards_due ON event_awards(given_at) WHERE given_at IS NULL;

-- Measurement for the digest: one row per event, phase and account seen starting a session (or landing a counted
-- catch). Phases: 'live' (the event), 'after' (EVENT.after past its end), and 'base' and 'base_after', the same hours
-- EVENT.baseline earlier. new = 1 when the account was made inside the phase; catches counts its landed fish there.
CREATE TABLE event_marks (
  event_id TEXT NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN ('base', 'base_after', 'live', 'after')),
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  new INTEGER NOT NULL DEFAULT 0,
  catches INTEGER NOT NULL DEFAULT 0,
  first_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, phase, account_id)
) WITHOUT ROWID;
