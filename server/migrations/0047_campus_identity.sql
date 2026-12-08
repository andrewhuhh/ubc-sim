CREATE TABLE IF NOT EXISTS campus_identity (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  standing TEXT,
  program TEXT,
  revision INTEGER NOT NULL,
  chosen INTEGER NOT NULL,
  next_change INTEGER NOT NULL
);
