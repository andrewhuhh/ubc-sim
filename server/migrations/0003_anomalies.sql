-- Writes the server corrected or refused, for abuse review (a wallet gain over the rate cap).
CREATE TABLE anomalies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  detail TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX anomalies_account ON anomalies(account_id, at);
