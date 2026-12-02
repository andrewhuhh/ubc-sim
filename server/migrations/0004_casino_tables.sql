-- Each poker table's bank: chips bought in there and not yet cashed out (server/econ.js). Cash-outs draw on it,
-- so chips at a table are conserved.
CREATE TABLE casino_tables (
  id TEXT PRIMARY KEY,
  chips INTEGER NOT NULL DEFAULT 0 CHECK (chips >= 0)
);
