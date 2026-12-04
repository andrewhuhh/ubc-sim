-- Fishing spot records (server/fishboard.js): the largest, smallest and rarest catch landed at each spot (a zone in
-- activities/fishing/fishzones.js). Every landed catch is offered to its zone's three rows, and a row changes only
-- when the catch beats it (score: kg for big, -kg for small, rarityOf in fishloot.js for rare), so the first to
-- land a tie keeps the record. The signboard at the spot reads them with GET /api/fish/records, with the
-- holder's current name.
CREATE TABLE fish_records (
  zone TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('big', 'small', 'rare')),
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  item TEXT NOT NULL,
  kg REAL NOT NULL,
  shiny INTEGER NOT NULL DEFAULT 0,
  score REAL NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (zone, kind)
);
